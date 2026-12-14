import test from "node:test";
import assert from "node:assert/strict";
import { ingest, respond, remind, priority } from "./engine.mjs";
const at = +new Date(2026, 11, 14, 15);
const brief = {
  at,
  subject: "Atlas",
  from: "maya@example.test",
  id: "1",
  thread: "a",
  body: "Use slide eight.",
};
const ask = {
  ...brief,
  id: "2",
  body: "Please submit the deck tomorrow at 10 AM.",
};
function setup() {
  const s = { log: [], tasks: [] };
  ingest(s, [brief, ask]);
  return s;
}
test("quiet until actionable", () => {
  const s = { log: [], tasks: [] };
  ingest(s, [brief]);
  assert.equal(s.log.length, 0);
});
test("relative deadline and context", () => {
  const s = setup();
  assert.equal(s.tasks[0].due, +new Date(2026, 11, 15, 10));
  assert.match(respond(s, "Show context").text, /slide eight/);
  assert.match(respond(s, "Why this priority?").text, /I rank/);
  assert.equal(priority(s.tasks[0], at), "High");
});
test("duplicate scan and reminder suppression", () => {
  const s = setup();
  ingest(s, [brief, ask]);
  for (let i = 0; i < 3; i++) remind(s, s.tasks[0].due - 300);
  assert.equal(s.log.length, 2);
});
for (const status of ["done", "dismissed"])
  test(status + " stays quiet", () => {
    const s = setup();
    s.tasks[0].status = status;
    ingest(s, [brief, ask]);
    remind(s, Infinity);
    assert.equal(s.log.length, 1);
    assert.equal(respond(s, "draft reply").draft, undefined);
  });
test("new date supersedes old date", () => {
  const s = setup();
  ingest(s, [ask, { ...brief, id: "3", body: "Moved to Friday at noon." }]);
  assert.equal(new Date(s.tasks[0].due).getDay(), 5);
  assert.equal(s.tasks.length, 1);
});
test("cancellation stops action", () => {
  const s = setup();
  ingest(s, [ask, { ...brief, id: "3", body: "No longer needed." }]);
  assert.equal(s.tasks[0].status, "cancelled");
});

test("an earlier meeting is not a due date", () => {
  const s = { log: [], tasks: [] };
  ingest(s, [
    { ...brief, body: "We met yesterday." },
    { ...ask, body: "Please send the deck." },
  ]);
  assert.equal(s.tasks[0].due, null);
});
test("prefer the delivery deadline over a meeting in the same sentence", () => {
  const s = { log: [], tasks: [] };
  ingest(s, [
    {
      ...ask,
      body: "For Friday's review, please submit the deck by tomorrow at 10 AM.",
    },
  ]);
  assert.equal(s.tasks[0].due, +new Date(2026, 11, 15, 10));
});
test("an informational follow-up preserves the deadline and reminder state", () => {
  const s = setup();
  const deadline = s.tasks[0].due;
  remind(s, deadline - 1000);
  ingest(s, [ask, { ...brief, id: "3", body: "The team met yesterday." }]);
  assert.equal(s.tasks[0].due, deadline);
  assert.equal(s.tasks[0].reminded, true);
  assert.equal(s.log.length, 2);
  assert.equal(s.tasks[0].mail.length, 2);
});
