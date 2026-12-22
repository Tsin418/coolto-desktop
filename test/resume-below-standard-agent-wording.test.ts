import assert from "node:assert/strict";
import test from "node:test";

import type { AgentMessage } from "@earendil-works/pi-agent-core";
import { COOLTO_SYSTEM_PROMPT } from "../src/agent/system-prompt.js";
import { canonicalizeResumeBoundaryResponse } from "../src/desktop/main/resume-boundary-response.js";
import { appendResumeRunFeedback, resumeRunFeedbackState } from "../src/desktop/main/resume-run-feedback.js";
import { STOP_APPLICATION_NOTICE } from "../src/desktop/main/resume-strategy-continuation.js";
import { createResumeReadTools } from "../src/tools/resume-tools.js";
import type { ResumeWorkspace } from "../src/resume/workspace/types.js";
import { cloudResumeFixture } from "./support/cloud-resume-fixture.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";

// The assistant used to say a below-standard draft "cannot be saved or exported". It can, once the
// user confirms the reasons, so what it says must match, and it must still say what would help.
async function stopped(codes: string[]): Promise<ResumeWorkspace> {
  const workspace = structuredClone((await createReadySaveFixture()).ready);
  workspace.compileResult = { ...workspace.compileResult, qualified: false, usageRatio: 0.4,
    violations: codes.map((code) => ({ code, message: "" })) as never };
  workspace.status = "needs_user_decision";
  workspace.materialRequest = { kind: "agent_declared", reason: "r", question: "q", status: "declined",
    requestedAt: "2026-07-01T00:00:00Z", resolution: "user_stopped_questions" };
  return workspace;
}
const user = (content: string) => ({ role: "user", content: [{ type: "text", text: content }], timestamp: 1 }) as AgentMessage;
const assistant = (content: string) => ({ role: "assistant", content: [{ type: "text", text: content }], timestamp: 3,
  usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
}) as unknown as AgentMessage;
const result = (toolName: string) => ({ role: "toolResult", toolCallId: "t", toolName, isError: false,
  content: [{ type: "text", text: "{}" }], timestamp: 2 }) as unknown as AgentMessage;
const text = (message: any) => message.content.map((part: any) => part.text ?? "").join("");

test("a stopped thin draft is described as below standard but usable", async () => {
  const messages = [user("就这样吧"), result("decline_resume_material"), assistant("internal")];
  const said = text(canonicalizeResumeBoundaryResponse(messages, await stopped(["page_underfilled", "bullet_tail_too_short"]), 0).at(-1));
  assert.match(said, /未达标/u);
  assert.match(said, /内容还没写满一页、有要点的最后一行太短/u);
  assert.match(said, /保存或导出.*确认/u);
  assert.match(said, /经历/u, "what would help");
  assert.doesNotMatch(said, /不能保存|不能导出/u);
});

test("a draft that really cannot be delivered is still described that way", async () => {
  const messages = [user("就这样吧"), result("decline_resume_material"), assistant("internal")];
  const said = text(canonicalizeResumeBoundaryResponse(messages, await stopped(["page_overflow"]), 0).at(-1));
  assert.match(said, /内容超出一页，暂时不能保存或导出/u);
});

test("the run summary says the same", async () => {
  const feedback = async (codes: string[]) => text(appendResumeRunFeedback({
    messages: [user("没有更多材料了"), result("apply_resume_content"), assistant("x")], userText: "没有更多材料了",
    state: resumeRunFeedbackState(await stopped(codes)),
  }).at(-1));
  assert.match(await feedback(["page_underfilled"]), /缺口：内容还没写满一页。可以在聊天中补充/u);
  assert.match(await feedback(["page_underfilled"]), /尚未达标[\s\S]*缺口[\s\S]*保存或导出.*确认/u);
  assert.doesNotMatch(await feedback(["page_overflow"]), /保存或导出/u);
});

test("the prompt and the strategy notice tell the truth about saving", () => {
  assert.match(COOLTO_SYSTEM_PROMPT, /未达标[^\n]*确认[^\n]*保存/u);
  assert.match(COOLTO_SYSTEM_PROMPT, /只有排版类不足/u);
  assert.doesNotMatch(COOLTO_SYSTEM_PROMPT, /只有全部真实门禁通过且待确认内容为 0 时，界面的/u);
  assert.doesNotMatch(STOP_APPLICATION_NOTICE, /不能用于保存/u);
});

test("the resume tools tell the assistant why a saved resume is below standard", async () => {
  const saved = { ...cloudResumeFixture(), qualityStatus: "needs_revision" as const,
    qualityIssues: [{ code: "page_underfilled", message: "内容还没写满一页" }] };
  const [list, get] = createResumeReadTools({
    listResumes: async () => [saved, cloudResumeFixture()], getResume: async () => saved,
  } as never);
  const [marked, passed] = (await list!.execute("l", {})).details as any[];
  assert.deepEqual(marked.qualityIssues, ["内容还没写满一页"]);
  assert.equal("qualityIssues" in passed, false);
  assert.deepEqual(((await get!.execute("g", { resumeId: "r" })).details as any).qualityIssues, ["内容还没写满一页"]);
});
