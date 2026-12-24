import assert from "node:assert/strict";
import test from "node:test";

import { guardStopHandled, tailoredResumeFallbackDecision } from
  "../src/resume/strategy/tailored-fallback.js";
import { executeAgentPrompt } from "../src/desktop/main/agent-runtime-prompt.js";
import { ResumeWorkspaceStore } from "../src/resume/workspace/workspace-store.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";

async function stopped(code: "bullet_tail_too_short" | "page_overflow") {
  const workspace = structuredClone((await createReadySaveFixture()).ready);
  workspace.compileResult.qualified = false;
  workspace.compileResult.violations = [{ code, message: code }];
  return workspace;
}

// A full page whose only fault was short last lines was called a failure, and the user was asked to
// take the general resume or to give up.
test("a draft that can be used is handed over, not answered with a choice", async () => {
  const workspace = await stopped("bullet_tail_too_short");
  assert.equal(tailoredResumeFallbackDecision(workspace, "maximum_turns"), undefined);
  assert.equal(guardStopHandled(workspace, "maximum_turns", true), true, "and it is not shown as a failed run");
  assert.equal(guardStopHandled(workspace, undefined, true), false, "a lost connection still is");
});

// Any usable resume in the chat hid every later failure: no credit left, or a stuck answer about mails.
test("a refused request and a stop in other work are still shown as failures", async () => {
  const workspace = await stopped("bullet_tail_too_short");
  assert.equal(guardStopHandled(workspace, "terminal_model_failure", true), false);
  assert.equal(guardStopHandled(workspace, "same_tool_outcome", false), false);
});

async function runStoppedBy(reason: string, toolName: string) {
  const store = new ResumeWorkspaceStore();
  store.restore(await stopped("bullet_tail_too_short"));
  let messages = [{ role: "user", content: "继续", timestamp: 1 },
    { role: "assistant", content: [{ type: "text", text: "好" }], timestamp: 2, usage: { cost: {} }, stopReason: "stop" },
    { role: "toolResult", toolCallId: "t", toolName, isError: false, details: {}, content: [{ type: "text", text: "{}" }], timestamp: 3 }] as never[];
  const agent = { prompt: async () => undefined, runStopError: "余额不足", runGuardStopReason: reason,
    getMessages: () => messages, replaceMessages: (next: never[]) => { messages = next; } };
  await executeAgentPrompt({ prompt: { text: "继续" } as never, resumeDrafts: {} as never, pendingAttachments: [],
    context: { agent, workspaceStore: store, artifactIdByCandidate: new Map(), currentUserMessage: {} } as never });
  return JSON.stringify(messages.at(-1));
}

test("the chat answers with the usable draft only when the writing itself got stuck", async () => {
  assert.match(await runStoppedBy("same_tool_sequence", "apply_resume_content"), /简历可以使用/u);
  await assert.rejects(runStoppedBy("terminal_model_failure", "apply_resume_content"), /余额不足/u);
  await assert.rejects(runStoppedBy("same_tool_sequence", "browser_read"), /余额不足/u);
});

test("a draft that cannot be used still offers the way on", async () => {
  const workspace = await stopped("page_overflow");
  assert.equal(tailoredResumeFallbackDecision(workspace, "maximum_turns")?.mode, "choose_resume_strategy");
  assert.equal(guardStopHandled(workspace, "maximum_turns", true), true);
});
