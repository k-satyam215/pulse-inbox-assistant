import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";

function Mark() {
  return (
    <span className="mark">
      <svg width="26" height="26" viewBox="0 0 28 28">
        <path
          d="M2 15h6l4-11 5 20 4-11h5"
          stroke="white"
          strokeWidth="2.5"
          strokeLinejoin="round"
          fill="none"
        />
      </svg>
    </span>
  );
}
function Draft({ m, i, act, demo, active }) {
  const [body, set] = useState(m.text);
  const [review, toggle] = useState(false);
  return (
    <article>
      <small>REPLY DRAFT</small>
      <h3>{m.subject}</h3>To · {m.to}
      <textarea
        aria-label="Reply"
        disabled={review || !!m.delivery || !active}
        value={body}
        maxLength={3000}
        onChange={(e) => set(e.target.value)}
      />
      {m.delivery ||
        (!active ? (
          "Draft inactive"
        ) : review ? (
          <>
            <p>
              {demo
                ? "This will simulate delivery."
                : "Send the message above to " + m.to + "?"}
            </p>
            <button
              className="primary"
              onClick={() => act("approve", m.draft, body, i)}
            >
              {demo ? "Approve simulation" : "Approve & send"}
            </button>{" "}
            <button onClick={() => toggle(false)}>Edit</button>
          </>
        ) : (
          <button disabled={!body.trim()} onClick={() => toggle(true)}>
            Review reply →
          </button>
        ))}
    </article>
  );
}
function App() {
  const [s, set] = useState(),
    [q, input] = useState(""),
    [error, warn] = useState(""),
    [busy, lock] = useState(false);
  const end = useRef();
  async function sync() {
    try {
      const r = await fetch("/state");
      set(await r.json());
      warn("");
    } catch {
      warn("Connection lost · reconnecting");
    }
  }
  useEffect(() => {
    sync();
    const timer = setInterval(sync, 1100);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    end.current?.scrollIntoView();
  }, [s?.log.length]);
  async function act(op, id, text, index) {
    lock(true);
    try {
      const r = await fetch("/act", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ op, id, text, index }),
      });
      if (!r.ok) throw Error();
      await sync();
    } catch {
      warn("Action unavailable. Check the current thread.");
    } finally {
      lock(false);
    }
  }
  if (!s) return <main>{error || "Connecting to Pulse…"}</main>;
  const open = s.tasks.filter((t) => t.status === "open");
  const chat = (text, id) => act("chat", id, text);
  return (
    <>
      <header>
        <b>
          <Mark />
          Pulse
        </b>
        <span className="muted">
          {s.demo ? "Test inbox" : "Live inbox"}　
          <span className="status">● {s.health}</span>
        </span>
        {s.demo && !s.tasks.length && (
          <button onClick={() => act("inject")}>＋ Introduce email</button>
        )}
      </header>
      <main>
        <section>
          <small>INBOX ASSISTANT　/　{open.length} OPEN</small>
          <h1>
            {s.log.length ? "Your inbox brief" : "I’m watching your inbox."}
          </h1>
          <div className="muted">
            {s.lastSync
              ? "Last checked " +
                new Date(s.lastSync).toLocaleTimeString() +
                " · Mail via MCP"
              : "Waiting for mailbox sync"}
          </div>
        </section>
        {!s.log.length && (
          <article className="empty">
            <Mark />
            <h2>You’re all caught up</h2>I’ll flag requests, connect related
            emails and remind you before deadlines.
            <p>Every reply waits for your approval.</p>
          </article>
        )}
        <div aria-live="polite">
          {s.log.map((m, i) => {
            const t = s.tasks.find((t) => t.thread === m.thread);
            return (
              <div key={i + m.text} className={m.user ? "user" : "row"}>
                {!m.user && <Mark />}
                <div className="message">
                  {m.draft ? (
                    <Draft
                      {...{
                        m,
                        i,
                        act,
                        demo: s.demo,
                        active: open.some((t) => t.id === m.draft),
                      }}
                    />
                  ) : (
                    <div className="copy">{m.text}</div>
                  )}
                  {t && (
                    <article>
                      <small className="tag">
                        {t.status === "open" ? t.priority : t.status}
                      </small>
                      <h2>{t.title}</h2>
                      <div className="muted">
                        {t.from} · {t.mail.length} message(s)
                      </div>
                      <p>{t.request}</p>
                      <strong>◷　{t.when}</strong>
                      <details>
                        <summary>View source thread</summary>
                        {t.mail.map((a) => (
                          <p key={a.id}>
                            <b>{a.from}</b>
                            <br />
                            {a.body}
                          </p>
                        ))}
                      </details>
                      {t.status === "open" && (
                        <div className="buttons">
                          <button
                            className="primary"
                            onClick={() => chat("Draft a reply", t.id)}
                          >
                            Draft reply ↗
                          </button>
                          <button onClick={() => act("done", t.id)}>
                            ✓ Done
                          </button>
                          <button onClick={() => act("dismissed", t.id)}>
                            Dismiss
                          </button>
                        </div>
                      )}
                    </article>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <div ref={end} />
      </main>
      <footer>
        <div className="dock">
          {error || (busy ? "Working…" : null)}
          <div className="buttons">
            {[
              "What’s pending?",
              "Why this priority?",
              "Show context",
              "Draft follow-up",
            ].map((a) => (
              <button key={a} onClick={() => chat(a)}>
                {a}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (q.trim()) {
                chat(q);
                input("");
              }
            }}
          >
            <input
              aria-label="Ask Pulse"
              maxLength={500}
              value={q}
              onChange={(e) => input(e.target.value)}
              placeholder="Ask about a deadline, thread or reply…"
            />
            <button
              className="primary"
              disabled={busy || !q.trim()}
              aria-label="Send chat"
            >
              ↑
            </button>
          </form>
        </div>
      </footer>
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
