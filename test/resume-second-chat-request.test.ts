import assert from "node:assert/strict";
import test from "node:test";

import { createResumeGenerationFollowUp } from "../src/desktop/main/resume-generation-follow-up.js";
import { ResumeWorkspaceStore } from "../src/resume/workspace/workspace-store.js";
import { createGetResumeWorkspaceTool } from "../src/tools/agent-orchestrated/get-workspace.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";
import { withoutPhone } from "./support/unusable-draft.js";

const read = async (tool: ReturnType<typeof createGetResumeWorkspaceTool>) =>
  JSON.parse((await tool.execute("get", {})).content.map((part) => part.type === "text" ? part.text : "").join(""));

// Results of earlier messages are cut from the context. A second request about the same draft got
// only a receipt, so the assistant could not see the line it was asked to change.
test("each user message can read the resume text once", async () => {
  const { ready } = await createReadySaveFixture();
  const store = new ResumeWorkspaceStore();
  store.restore(ready);
  let message = 1;
  const tool = createGetResumeWorkspaceTool(store, () => message);
  assert.ok((await read(tool)).resume.items.length);
  assert.equal((await read(tool)).resume, undefined, "a second look for the same message stays short");
  message = 2;
  assert.ok((await read(tool)).resume.items.length);
});

// The same order was sent after every answer without a tool call, up to the limit of the run.
test("an ignored order about an open question is repeated once, not up to the run limit", async () => {
  const { ready } = await createReadySaveFixture();
  const store = new ResumeWorkspaceStore();
  store.restore({ ...withoutPhone(ready), status: "needs_user_decision", compileResult: { ...ready.compileResult, qualified: false,
    usageRatio: 0.3, violations: [{ code: "page_underfilled", message: "" }] }, materialRequest: {
    kind: "page_fill_stalled", reason: "r", question: "还有哪些事实？", requestedAt: new Date(0).toISOString(),
  } } as never);
  const followUp = createResumeGenerationFollowUp(store, () => 1000, () => "把第一条改短一点");
  const answer = { role: "assistant", content: [{ type: "text", text: "好的" }], timestamp: 1001 } as never;
  const sent = [1, 2, 3, 4].map(() => Boolean(followUp(1, answer)));
  assert.deepEqual(sent, [true, true, false, false]);
  assert.ok(followUp(2, answer), "a new message starts again");
});
