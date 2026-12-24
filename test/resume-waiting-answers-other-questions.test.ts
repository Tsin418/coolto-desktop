import assert from "node:assert/strict";
import test from "node:test";

import type { AgentMessage } from "@earendil-works/pi-agent-core";

import { hasNoMoreResumeMaterialIntent } from "../src/desktop/main/no-material-intent.js";
import { asksSomethingElse } from "../src/desktop/main/own-request.js";
import { createResumeGenerationFollowUp } from "../src/desktop/main/resume-generation-follow-up.js";
import { appendResumeRunFeedback } from "../src/desktop/main/resume-run-feedback.js";
import { didOtherWork } from "../src/desktop/main/user-draft-edit.js";
import { ResumeWorkspaceStore } from "../src/resume/workspace/workspace-store.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";
import { withoutPhone } from "./support/unusable-draft.js";

const user = (text: string) => ({ role: "user", content: text, timestamp: 1 }) as AgentMessage;
const said = (text: string) =>
  ({ role: "assistant", content: [{ type: "text", text }], usage: {}, timestamp: 2 }) as unknown as AgentMessage;
const used = (toolName: string) =>
  ({ role: "toolResult", toolName, toolCallId: "t", content: [], isError: false, timestamp: 2 }) as unknown as AgentMessage;
const textOf = (message: AgentMessage | undefined) => (message as any).content[0].text as string;

async function followUp(text: string, otherWork = false) {
  const { ready } = await createReadySaveFixture();
  const store = new ResumeWorkspaceStore();
  store.restore({ ...withoutPhone(ready), status: "needs_user_decision", compileResult: { ...ready.compileResult, qualified: false,
    usageRatio: 0.3, violations: [{ code: "page_underfilled", message: "" }] }, materialRequest: {
    kind: "page_fill_stalled", reason: "r", question: "还有哪些事实？", requestedAt: new Date(0).toISOString(),
  } } as never);
  return createResumeGenerationFollowUp(store, () => 1000, () => text, () => false, () => otherWork)(1, said("好的") as never);
}

// A resume that cannot be used yet waits for more facts.
// Every later message counted as the answer to that: the reply to "看看这个岗位 https://…" was thrown
// away, the model had to call a resume tool, and the chat repeated what the resume lacks.
test("while a resume waits for facts, another question keeps its own answer", async () => {
  for (const text of ["SQL 窗口函数一般怎么考？", "帮我看看这个岗位 https://jobs.example.com/1", "讲讲数据分析面试要准备什么",
    "这份简历还差什么？", "How should I prepare for the interview?"]) {
    assert.equal(await followUp(text), undefined, text);
  }
  assert.equal(await followUp("【数据分析实习生】任职要求：熟练使用 SQL", true), undefined, "the model prepared the job card");
});

test("facts, and changes asked for as a question, are still written into the resume", async () => {
  for (const text of ["我还带过 3 名同学每周评审需求", "分析了 5 个渠道的投放数据", "能帮我把这句加进去吗？", "没有更多了"]) {
    assert.ok(await followUp(text), text);
  }
});

test("having acted on the message in another area is read from its own turn only", () => {
  const other = [user("分析匹配度"), used("prepare_match_analysis")];
  assert.equal(didOtherWork(other), true);
  assert.equal(didOtherWork([...other, said("好了"), user("我还做过问卷"), used("get_resume_workspace")]), false);
});

test("a question with 没有 in it is not the answer 'nothing more'", () => {
  for (const text of ["这个岗位有没有笔试？", "有没有其他适合我的岗位", "我没有学过窗口函数，面试怎么准备？"]) {
    assert.equal(hasNoMoreResumeMaterialIntent(text), false, text);
  }
  for (const text of ["没有", "没有更多材料了", "这些都没有", "没有其他了，可以生成了吗？"]) {
    assert.equal(hasNoMoreResumeMaterialIntent(text), true, text);
  }
});

test("a message that only names a report or material keeps its answer", () => {
  const state = { ready: false, violationCodes: ["page_underfilled"], blockerCodes: [] };
  const last = (text: string, ...turn: AgentMessage[]) =>
    textOf(appendResumeRunFeedback({ messages: [user(text), ...turn, said("先补 A/B 实验。")], userText: text, state }).at(-1));
  assert.equal(last("匹配报告里的缺口怎么补？"), "先补 A/B 实验。");
  assert.equal(last("这个岗位要求了解大模型"), "先补 A/B 实验。");
  const attached = "请看这份附件\n<attachment_notice>a.pdf</attachment_notice>";
  assert.equal(last(attached, used("prepare_jd_import")), "先补 A/B 实验。", "the file was a job");
  assert.equal(last(attached, used("record_experience_material_chunk")), "先补 A/B 实验。", "the file is in the library");
  assert.match(last("用我发的文件修改"), /没有从你提供的文件中提取到/u);
});

test("context added by the host is not read as the user's words", () => {
  assert.equal(asksSomethingElse("讲讲面试流程\n\n<resume_reference>\n改\n</resume_reference>"), true);
});
