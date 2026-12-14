import { parse } from "chrono-node";

export function analyze(messages) {
  const last = messages.at(-1);
  if (
    /\b(cancelled|canceled|no longer needed|no action required|already submitted)\b/i.test(
      last.body,
    )
  )
    return { closed: true };
  const actionable =
    /\b(please|can you|could you|kindly|submit|need you|action required|deadline|due by|pending approval|waiting for)\b/i;
  const sentences = messages
    .slice()
    .reverse()
    .flatMap((m) =>
      m.body
        .split(/(?<=[.!?])\s+|\n/)
        .map((text) => ({ text: text.trim(), at: m.at })),
    );
  const match = sentences.find((s) => actionable.test(s.text));
  if (!match) return null;
  const request = match.text;
  // A meeting date in the surrounding thread isn't necessarily a deadline.
  let date;
  for (const sentence of sentences) {
    const explicit =
      /\b(deadline|due|moved to|extended to|rescheduled to|no later than|by|before)\b/i;
    if (
      sentence !== match &&
      !explicit.test(sentence.text) &&
      !actionable.test(sentence.text)
    )
      continue;
    const dates = parse(sentence.text, new Date(sentence.at), {
      forwardDate: true,
    });
    date =
      dates.find((d) =>
        /\b(by|before|due|deadline|no later than|moved to|extended to|rescheduled to)\s*(?:is|on|:)?\s*$/i.test(
          sentence.text.slice(0, d.index),
        ),
      ) || dates[0];
    if (date) break;
  }
  const d = date?.start.date();
  if (d && !date.start.isCertain("hour")) d.setHours(17, 0, 0, 0);
  return { request: request.slice(0, 350), due: d?.getTime() || null };
}
export function priority(t, now = Date.now()) {
  if (!t.due) return "Review";
  return t.due < now
    ? "Overdue"
    : t.due - now <= 86400000
      ? "High"
      : "Upcoming";
}
export function when(t) {
  return t.due
    ? new Date(t.due).toLocaleString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZoneName: "short",
      })
    : "No deadline found";
}
export function ingest(s, mail) {
  const m = mail.at(-1),
    old = s.tasks.find((t) => t.thread === m.thread);
  const info = analyze(mail);
  if (!info) return;
  if (info.closed) {
    if (old && old.status === "open") {
      old.status = "cancelled";
      s.log.push({
        text: "The sender closed the request for " + old.title + ".",
      });
    }
    return;
  }
  if (old && old.status !== "open") return;
  const task = {
    ...info,
    id: m.id,
    thread: m.thread,
    title: m.subject.replace(/^(re: *)+/i, ""),
    from: m.from,
    mail,
    status: "open",
  };
  if (old) {
    const same = old.request === info.request && old.due === info.due;
    Object.assign(old, task);
    if (same) return;
    delete old.reminded;
  } else s.tasks.push(task);
  s.focus = m.thread;
  s.log.push({
    thread: m.thread,
    text: old
      ? "The request changed. I updated the details below."
      : "I found a request that needs your attention.",
  });
}
export function remind(s, now = Date.now()) {
  for (const t of s.tasks)
    if (t.status === "open" && t.due && !t.reminded && t.due - now <= 3600000) {
      t.reminded = true;
      s.log.push({
        text:
          t.title + (t.due < now ? " is overdue." : " is due within an hour."),
        thread: t.thread,
      });
    }
}
export function respond(s, q) {
  const open = s.tasks
    .filter((t) => t.status === "open")
    .sort((a, b) => (a.due || Infinity) - (b.due || Infinity));
  if (/priorities|what.*next|pending|open tasks/i.test(q))
    return {
      text:
        open.map((t, i) => [i + 1, t.title, when(t)].join(" · ")).join("\n") ||
        "All caught up. I’ll keep watching your inbox.",
    };
  const t =
    s.tasks.find((t) => q.toLowerCase().includes(t.title.toLowerCase())) ||
    s.tasks.find((t) => t.thread === s.focus) ||
    open[0];
  if (!t)
    return { text: "No requests yet. I’ll notify you here when one arrives." };
  s.focus = t.thread;
  if (/draft|reply|follow.up|respond/i.test(q) && t.status === "open") {
    const action = t.request
      .replace(/^(please|kindly|can you|could you)\s+/i, "")
      .replace(/[.?]$/, "");
    return {
      draft: t.id,
      to: t.from,
      subject: "Re: " + t.mail.at(-1).subject,
      text: /follow.up/i.test(q)
        ? "Hi,\n\nFollowing up on " +
          t.title +
          ". Are there any updates or changes I should account for?\n\nThanks!"
        : "Hi,\n\nThanks for the details. I understand the request is to " +
          action +
          ". I’ll let you know if anything changes.\n\nBest",
    };
  }
  if (/when|due|deadline/i.test(q))
    return { text: t.title + " · " + when(t) + "\n" + t.request };
  if (/why|urgent/i.test(q))
    return {
      text:
        priority(t) +
        " · " +
        when(t) +
        "\n" +
        t.from +
        " asked for action. I rank dated requests first and flag anything due within 24 hours.",
    };
  return {
    text:
      t.title +
      " · " +
      t.status +
      "\n" +
      t.mail.map((m) => m.from + " — " + m.body.slice(0, 450)).join("\n\n") +
      "\n\nYou can ask about the deadline, priority or a reply draft.",
  };
}
