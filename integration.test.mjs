import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { once } from "node:events";
import { unlinkSync } from "node:fs";
test(
  "Express → MCP → test mailbox → approval → restart",
  { timeout: 45000 },
  async () => {
    const PORT = String(20000 + Math.floor(Math.random() * 20000));
    const origin = "http://127.0.0.1:" + PORT;
    let child;
    async function waitFor(condition) {
      for (let i = 0; i < 80; i++) {
        await sleep(200);
        if (child.exitCode !== null) throw Error("Server exited");
        let state;
        try {
          state = await (await fetch(origin + "/state")).json();
        } catch {
          continue;
        }
        if (condition(state)) return state;
      }
      throw Error("State timeout");
    }
    function start() {
      child = spawn(process.execPath, ["server.mjs"], {
        env: {
          ...process.env,
          MAIL_USER: "",
          MAIL_PASS: "",
          LOCAL_MODEL: "",
          PORT,
        },
        stdio: "inherit",
      });
      return waitFor((s) => s.demo && s.lastSync);
    }
    async function stop() {
      if (child?.exitCode === null && !child.killed) {
        const done = once(child, "exit");
        child.kill();
        await done;
      }
    }
    async function post(op, extra = {}) {
      return (
        await fetch(origin + "/act", {
          method: "POST",
          headers: { origin, "content-type": "application/json" },
          body: JSON.stringify({ op, ...extra }),
        })
      ).status;
    }
    try {
      assert.equal((await start()).log.length, 0);
      const local = "http://localhost:" + PORT;
      const localState = await fetch(local + "/state");
      assert.equal(localState.status, 200);
      const inject = await fetch(local + "/act", {
        method: "POST",
        headers: { origin: local, "content-type": "application/json" },
        body: JSON.stringify({ op: "inject" }),
      });
      assert.equal(inject.status, 200);
      const s = await waitFor((s) => s.tasks.length === 1);
      assert.equal(s.tasks[0].mail.length, 2);
      const approval = { id: "ask", text: "Thanks", index: 2 };
      assert.equal(await post("approve", approval), 409);
      assert.equal(await post("chat", { text: "Draft reply" }), 200);
      assert.equal(await post("approve", approval), 200);
      assert.equal(await post("approve", approval), 409);
      assert.equal(await post("dismissed", { id: "ask" }), 200);
      await stop();
      const restored = await start();
      assert.equal(restored.tasks[0].status, "dismissed");
      assert.equal(restored.log.length, 4);
      assert.match(restored.log[2].delivery, /Simulated/);
    } finally {
      await stop();
      for (const ext of [".json", ".mail.json"])
        try {
          unlinkSync(".data/demo" + PORT + ext);
        } catch {}
    }
  },
);
