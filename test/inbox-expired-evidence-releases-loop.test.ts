import assert from "node:assert/strict";
import test from "node:test";

import { mailLoop, mailMessage, pagesAdapter } from "./support/inbox-loop-fixture.js";

// A fetched mail keeps a 7-day encrypted copy. One that expired before it was classified
// can never be classified, and "仍有 N 封邮件未分类" then refused every wait/complete for good.
const classification = {
  kind: "interview_invite" as const, confidence: 95, applicationId: null,
  rationale: "Explicit invitation.",
};

test("a mail delivered again after its copy expired is readable and classifiable again", async () => {
  // Gmail's 404 fallback re-lists the last 30 days, so the same message id comes back.
  const loop = await mailLoop(pagesAdapter([mailMessage("m-1")], [mailMessage("m-1")], [mailMessage("m-1")]));
  const [first] = await loop.controller.fetch({ connectionId: "gmail-1" });
  loop.evidence.expireAll();

  const again = await loop.controller.fetch({ connectionId: "gmail-1" });
  assert.equal(again.length, 1);
  const message = await loop.controller.readEvent(again[0]!.eventId);
  assert.equal(message.bodyText, "Please pick a slot for interview m-1.");
  // An agent still holding the id from the resumed run's event list reaches the same mail.
  assert.equal((await loop.controller.readEvent(first!.eventId)).sourceMessageId, "m-1");

  const third = await loop.controller.fetch({ connectionId: "gmail-1" });
  assert.deepEqual(third.map((event) => event.eventId), [again[0]!.eventId], "no further duplicate");
  await assert.rejects(loop.wait(), /仍有 1 封邮件未分类/u);
  await loop.controller.record({
    ...classification, eventId: first!.eventId, evidenceQuotes: ["pick a slot"],
  });
  assert.equal((await loop.controller.list()).length, 1);
  assert.equal((await loop.wait()).status, "waiting");
});

test("a mail whose copy expired for good is reported and stops blocking the loop", async () => {
  const loop = await mailLoop(pagesAdapter([mailMessage("m-1")]));
  const [event] = await loop.controller.fetch({ connectionId: "gmail-1" });
  loop.evidence.expireAll();
  await assert.rejects(loop.wait(), /仍有 1 封邮件未分类/u);
  await assert.rejects(loop.controller.record({
    ...classification, eventId: event!.eventId, evidenceQuotes: [],
  }), /已过期.*不再待处理.*用户/u);
  assert.equal((await loop.wait()).status, "waiting");
});

test("listing signals or fetching also releases expired mail the agent has no id for", async () => {
  for (const release of ["list", "fetch"] as const) {
    const loop = await mailLoop(pagesAdapter([mailMessage("m-1"), mailMessage("m-2")]));
    await loop.controller.fetch({ connectionId: "gmail-1" });
    loop.evidence.expireAll();
    if (release === "list") await loop.controller.list();
    else assert.deepEqual(await loop.controller.fetch({ connectionId: "gmail-1" }), []);
    assert.equal((await loop.wait()).status, "waiting", release);
  }
});

test("a copy that is only temporarily unreadable is not given up", async () => {
  const loop = await mailLoop(pagesAdapter([mailMessage("m-1")]));
  const [event] = await loop.controller.fetch({ connectionId: "gmail-1" });
  loop.evidence.failReads = true;
  await assert.rejects(loop.controller.readEvent(event!.eventId), /EBUSY/u);
  loop.evidence.failReads = false;
  await assert.rejects(loop.wait(), /仍有 1 封邮件未分类/u);
  assert.equal((await loop.controller.readEvent(event!.eventId)).sourceMessageId, "m-1");
});

test("a classified mail keeps its signal when its copy expires", async () => {
  const loop = await mailLoop(pagesAdapter([mailMessage("m-1")], [mailMessage("m-1")]));
  const [event] = await loop.controller.fetch({ connectionId: "gmail-1" });
  await loop.controller.record({ ...classification, eventId: event!.eventId, evidenceQuotes: [] });
  loop.evidence.expireAll();
  await assert.rejects(loop.controller.readEvent(event!.eventId), /已过期/u);
  const [again] = await loop.controller.fetch({ connectionId: "gmail-1" });
  assert.equal(again!.eventId, event!.eventId);
  assert.equal((await loop.harness.events.get(loop.taskId, event!.eventId)).status, "delivered");
  assert.equal((await loop.wait()).status, "waiting");
});

test("mail fetched before a checkpoint is offered again until it is classified", async () => {
  // A checkpoint acknowledges the events, so a resumed run's prompt no longer lists their ids,
  // and the mailbox cursor has already moved past them.
  const loop = await mailLoop(pagesAdapter([mailMessage("m-1"), mailMessage("m-2")], [mailMessage("m-3")]));
  const fetched = await loop.controller.fetch({ connectionId: "gmail-1" });
  await loop.controller.record({ ...classification, eventId: fetched[0]!.eventId, evidenceQuotes: [] });
  await loop.lifecycle.checkpoint({ summary: "half way" });
  await loop.harness.tasks.setHostStatus(loop.taskId, "paused");
  await loop.harness.tasks.startRun({ taskId: loop.taskId, wakeCause: "user" });
  assert.deepEqual(await loop.harness.events.pending(loop.taskId), []);

  const resumed = await loop.newController().fetch({ connectionId: "gmail-1" });
  assert.deepEqual(resumed.map((event) => event.subject),
    ["Interview invitation m-3", "Interview invitation m-2"]);
  assert.equal(resumed[1]!.eventId, fetched[1]!.eventId);
});
