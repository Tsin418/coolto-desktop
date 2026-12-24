import assert from "node:assert/strict";
import test from "node:test";

import type { AgentMessage } from "@earendil-works/pi-agent-core";
import { COOLTO_SYSTEM_PROMPT } from "../src/agent/system-prompt.js";
import { canonicalizeResumeBoundaryResponse } from "../src/desktop/main/resume-boundary-response.js";
import { appendResumeRunFeedback } from "../src/desktop/main/resume-run-feedback.js";
import { resumeRunFeedbackState } from "../src/desktop/main/resume-run-feedback-state.js";
import { STOP_APPLICATION_NOTICE } from "../src/desktop/main/resume-strategy-continuation.js";
import { createResumeReadTools } from "../src/tools/resume-tools.js";
import type { ResumeWorkspace } from "../src/resume/workspace/types.js";
import { cloudResumeFixture } from "./support/cloud-resume-fixture.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";

// The assistant used to say a below-standard draft "cannot be saved or exported" or "is not
// finished". It can be used as it is; what it lacks is one line, not a reason to stop the user.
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

test("a stopped thin draft is described as usable, with what it lacks in one line", async () => {
  const messages = [user("就这样吧"), result("decline_resume_material"), assistant("internal")];
  const said = text(canonicalizeResumeBoundaryResponse(messages, await stopped(["page_underfilled", "bullet_tail_too_short"]), 0).at(-1));
  assert.match(said, /^已停止追问。简历可以使用，可以在预览上方保存或导出。/u);
  assert.match(said, /提示：版面还空着约 60%；有一条要点的最后一行偏短。/u);
  assert.match(said, /继续排版/u);
  assert.doesNotMatch(said, /未达标|未完成|不能|确认|[？?]/u);
});

test("a draft that really cannot be delivered is still described that way", async () => {
  const messages = [user("就这样吧"), result("decline_resume_material"), assistant("internal")];
  const said = text(canonicalizeResumeBoundaryResponse(messages, await stopped(["page_overflow"]), 0).at(-1));
  assert.match(said, /内容超出一页，暂时不能保存或导出/u);
});

test("the run summary says the same, and offers to add facts without asking again", async () => {
  const feedback = async (codes: string[], userText = "没有更多材料了", before: AgentMessage[] = []) => text(appendResumeRunFeedback({
    messages: [...before, user(userText), result("apply_resume_content"), assistant("x")], userText,
    state: resumeRunFeedbackState(await stopped(codes)),
  }).at(-1));
  const usable = await feedback(["page_underfilled"]);
  assert.match(usable, /简历可以使用[\s\S]*提示：版面还空着约 60%。/u);
  assert.doesNotMatch(usable, /随时告诉我|[？?]/u, "the user said there is nothing more");
  assert.match(await feedback(["page_underfilled"], "生成通用简历"), /想起新的真实经历时，随时告诉我/u);
  assert.match(await feedback(["page_overflow"]), /还不能使用。\n缺口：当前内容超过一页/u);
  assert.doesNotMatch(await feedback(["page_overflow"]), /保存或导出/u);
});

test("the prompt and the strategy notice tell the truth about saving", () => {
  assert.match(COOLTO_SYSTEM_PROMPT, /未达标但可以使用[^\n]*直接保存和导出/u);
  assert.match(COOLTO_SYSTEM_PROMPT, /只有排版类不足/u);
  assert.match(COOLTO_SYSTEM_PROMPT, /不得说成已达标，也不得说不能用/u);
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
