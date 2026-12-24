import assert from "node:assert/strict";
import test from "node:test";

import type { AgentMessage } from "@earendil-works/pi-agent-core";

import {
  appendControlledAssistantMessage,
  appendResumeRunFeedback,
} from "../src/desktop/main/resume-run-feedback.js";
import { resumeRunFeedbackState, type ResumeRunFeedbackState } from
  "../src/desktop/main/resume-run-feedback-state.js";
import { replaceFailedResumeRunWithStrategyMessage } from
  "../src/desktop/main/resume-strategy-messages.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";

test("controlled assistant notice is persisted as a public message", () => {
  const messages = [assistantText("准备审批", 1)];
  const result = appendControlledAssistantMessage(
    messages,
    "OK，已经确认要生成简历了，我现在开始生成。",
    2,
  );

  assert.equal(text(result.at(-1)), "OK，已经确认要生成简历了，我现在开始生成。");
  assert.equal(result.at(-1)?.timestamp, 2);
});

test("strategy fallback removes the failed turn narration", () => {
  const messages = [
    { role: "user", content: "生成 YSL 简历", timestamp: 1 } as AgentMessage,
    assistantText("WorkUnit 与 8000 字内部推演", 2),
  ];
  const result = replaceFailedResumeRunWithStrategyMessage(
    messages,
    "现有经历与岗位匹配度太低，请选择下一步。",
  );

  assert.equal(result.length, 2);
  assert.equal(text(result.at(-1)), "现有经历与岗位匹配度太低，请选择下一步。");
  // Without the clock: the new message is stamped with the time, whose digits can hold "8000".
  const said = JSON.stringify(result.map((message) => ({ ...message, timestamp: 0 })));
  assert.doesNotMatch(said, /WorkUnit|8000/u);
});

test("file-backed update reports only the successful user outcome", () => {
  const messages = appendResumeRunFeedback({
    messages: turn("请用我发的文件修改", "add_resume_material", {
      addedEvidence: [{ text: "verified" }],
    }),
    userText: "请用我发的文件修改",
    state: readyState(),
  });

  assert.equal(
    text(messages.at(-1)),
    "已根据你提供的文件完成修改。当前简历已全部达标，可以预览、保存和导出。",
  );
  assert.doesNotMatch(text(messages.at(-1)), /页面|事实校验|JD|revision|%/u);
});

test("a mechanically ready fallback resume discloses limited targeting", () => {
  const messages = appendResumeRunFeedback({
    messages: turn("我没有更多材料了", "apply_resume_content", {}),
    userText: "我没有更多材料了",
    state: { ...readyState(), targetingQuality: "limited" },
  });

  assert.match(text(messages.at(-1)), /岗位定向证据有限/u);
  assert.match(text(messages.at(-1)), /可以预览、保存和导出/u);
});

test("a skipped critical-skill warning stays visible on an exportable resume", () => {
  const messages = appendResumeRunFeedback({
    messages: turn("我没有相关经历，跳过这个警告", "confirm_no_resume_material", {}),
    userText: "我没有相关经历，跳过这个警告",
    state: {
      ...readyState(),
      targetingQuality: "limited",
      warningCodes: ["critical_skill_evidence_missing"],
    },
  });

  assert.match(text(messages.at(-1)), /关键能力仍缺少可核验的经历支持/u);
  assert.match(text(messages.at(-1)), /可以预览、保存和导出/u);
});

test("file-backed update explains natural-language gaps without metrics", () => {
  const messages = appendResumeRunFeedback({
    messages: turn("这是我的 BlueHarbor 作品", "add_resume_material", {
      addedEvidence: [{ text: "verified" }],
    }),
    userText: "这是我的 BlueHarbor 作品",
    state: incompleteState(["bullet_tail_too_short"]),
  });

  assert.match(text(messages.at(-1)), /^已根据你提供的文件完成修改，但当前简历还不能使用。/u);
  assert.match(text(messages.at(-1)), /缺口：部分经历要点的最后一行仍过短/u);
  assert.doesNotMatch(text(messages.at(-1)), /66\.7|75|页面占比|事实校验/u);
});

test("facts typed in the chat are not called a file", () => {
  const question = "我还带过 3 名同学每周评审需求";
  const messages = appendResumeRunFeedback({
    messages: turn(question, "add_resume_material", { addedEvidence: [{ text: "verified" }] }),
    userText: question,
    state: incompleteState(["bullet_tail_too_short"]),
  });
  assert.match(text(messages.at(-1)), /^已按你提供的内容完成修改，但当前简历还不能使用。/u);
});

test("no-material confirmation refuses invention and returns the gap", () => {
  const messages = appendResumeRunFeedback({
    messages: turn("这些都没有", "confirm_no_resume_material", {}),
    userText: "这些都没有，你直接补充吧",
    state: incompleteState(["page_underfilled"]),
  });

  assert.match(text(messages.at(-1)), /不会补写不存在的经历/u);
  assert.match(text(messages.at(-1)), /缺口：现有内容还不足以形成完整的一页简历/u);
});

test("a file request without an applied tool result reports no modification", () => {
  const messages = appendResumeRunFeedback({
    messages: turn("用我发的文件修改", "get_resume_workspace", {}),
    userText: "用我发的文件修改",
    state: incompleteState(["bullet_tail_too_short"]),
  });

  assert.match(text(messages.at(-1)), /没有从你提供的文件中提取到可安全写入的内容/u);
  assert.match(text(messages.at(-1)), /请确认文件已成功附加/u);
});

// Resumes are full of these words: "领域模型", "技术文件", "分析报告".
test("a change that mentions a model, a report or material is not taken for a file", () => {
  const said = (userText: string, details: object) => text(appendResumeRunFeedback({
    messages: turn(userText, "apply_resume_content", details), userText, state: readyState() }).at(-1));
  for (const request of ["把「指导新人熟悉领域模型」改成「带领新人熟悉领域模型」", "用我的材料生成一份通用简历",
    "请基于这份匹配报告生成简历", "按我发的文件改一下措辞"]) {
    assert.match(said(request, {}), /^本轮修改已完成。/u, request);
  }
  for (const request of ["把「熟悉领域模型」改成「精通领域模型」", "把「开发风控模型」改成「主导风控模型」"]) {
    assert.match(said(request, { writeRejectedReason: "x" }), /^这次没有改动简历，草稿保持原样。/u, request);
  }
});

test("an existing model summary is replaced by the controlled outcome", () => {
  const messages = turn("继续修改", "apply_resume_content", {});
  messages.push(assistantText("页面占比 97%，事实校验通过。", 4));
  const result = appendResumeRunFeedback({
    messages,
    userText: "继续修改",
    state: incompleteState(["bullet_tail_too_short"]),
  });

  assert.equal(result.length, messages.length);
  assert.match(text(result.at(-1)), /^本轮修改已完成，但当前简历还不能使用。/u);
  assert.doesNotMatch(text(result.at(-1)), /页面占比|事实校验|97%/u);
});

test("a run whose writes all failed never claims a finished change", () => {
  const said = (toolName: string, details: object, isError: boolean, userText = "把第一条改短") => {
    const messages = turn(userText, toolName, details);
    Object.assign(messages.at(-1)!, { isError });
    return text(appendResumeRunFeedback({
      messages, userText, state: incompleteState(["page_underfilled"]) }).at(-1));
  };
  for (const answer of [
    said("apply_resume_content", {}, true),
    said("create_resume_workspace", { status: "rejected", writeRejectedReason: "x" }, false),
    said("apply_resume_content", { writeRejectedReason: "x" }, false),
  ]) {
    assert.match(answer, /^这次没有改动简历，草稿保持原样。/u);
    assert.doesNotMatch(answer, /完成/u);
  }
  assert.match(said("apply_resume_content", {}, true, "没有更多材料了"), /^收到，我不会补写不存在的经历，草稿保持原样。/u);
});

test("a run the user stopped is not summed up as finished", () => {
  const messages = turn("请生成一份通用简历", "create_resume_workspace", {});
  assert.equal(appendResumeRunFeedback({ messages, userText: "请生成一份通用简历", stopped: true,
    state: incompleteState(["page_underfilled"]) }), messages);
});

test("writes that left the text as it was are not called a finished change", async () => {
  const { ready } = await createReadySaveFixture();
  const same = { ...structuredClone(ready), revision: ready.revision + 3 };
  assert.equal(resumeRunFeedbackState(same, ready)?.unchanged, true);
  assert.equal(resumeRunFeedbackState(same)?.unchanged, undefined, "a new resume has nothing to compare with");
  const messages = appendResumeRunFeedback({
    messages: turn("没有更多材料了", "apply_resume_content", {}),
    userText: "没有更多材料了",
    state: { ...incompleteState(["page_underfilled"]), unchanged: true },
  });
  assert.match(text(messages.at(-1)), /^收到，我不会补写不存在的经历，草稿保持原样。/u);
});

test("what is missing for a new resume is not replaced by a summary of the old draft", () => {
  const messages = turn("再生成一份", "create_resume_workspace", { status: "missing_prerequisites" });
  messages.push(assistantText("现在还不能生成简历，缺少：电话。", 4));
  assert.deepEqual(appendResumeRunFeedback({
    messages, userText: "再生成一份", state: incompleteState(["page_underfilled"]) }), messages);
});

test("an authoritative material question remains unchanged", () => {
  const messages = turn("暂时想不到", "confirm_no_resume_material", {});
  messages.push(assistantText("【帮你一起回忆】请确认是否做过项目筛选。", 4));
  const result = appendResumeRunFeedback({
    messages,
    userText: "暂时想不到",
    state: incompleteState(["bullet_tail_too_short"]),
  });

  assert.equal(result.length, messages.length);
  assert.equal(text(result.at(-1)), "【帮你一起回忆】请确认是否做过项目筛选。");
});

function readyState(): ResumeRunFeedbackState {
  return { ready: true, violationCodes: [], blockerCodes: [] };
}

function incompleteState(violationCodes: string[]): ResumeRunFeedbackState {
  return { ready: false, violationCodes, blockerCodes: [] };
}

function turn(userText: string, toolName: string, details: object): AgentMessage[] {
  return [
    { role: "user", content: userText, timestamp: 1 } as AgentMessage,
    assistantToolCall(toolName, 2),
    {
      role: "toolResult",
      toolCallId: "call-1",
      toolName,
      content: [{ type: "text", text: "{}" }],
      details,
      isError: false,
      timestamp: 3,
    },
  ];
}

function assistantToolCall(name: string, timestamp: number): AgentMessage {
  return {
    ...assistantBase(timestamp),
    content: [{ type: "toolCall", id: "call-1", name, arguments: {} }],
    stopReason: "toolUse",
  } as AgentMessage;
}

function assistantText(value: string, timestamp: number): AgentMessage {
  return { ...assistantBase(timestamp), content: [{ type: "text", text: value }] } as AgentMessage;
}

function assistantBase(timestamp: number) {
  return {
    role: "assistant" as const,
    api: "openai-completions" as const,
    provider: "deepseek",
    model: "test-model",
    content: [],
    stopReason: "stop" as const,
    usage: {
      input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
    },
    timestamp,
  };
}

function text(message: AgentMessage | undefined): string {
  if (!message || message.role !== "assistant") return "";
  return message.content.flatMap((part) => part.type === "text" ? [part.text] : []).join("\n");
}

test("the answer fits a new resume, a change that waits and a page that was laid out again", async () => {
  const usable = { hint: "版面还空着约 20%；有一条要点的最后一行偏短", canPolish: true, missingSkills: [] };
  const said = (toolName: string, extra: object) => text(appendResumeRunFeedback({
    messages: turn("生成简历", toolName, {}), userText: "生成简历",
    state: { ...incompleteState(["page_underfilled"]), usable, ...extra } }).at(-1));
  const created = said("create_resume_workspace", {});
  const changed = said("apply_resume_content", { pending: true });
  const polished = said("apply_resume_content", { pending: true, polished: true, usable: { ...usable, canPolish: false } });
  const same = said("apply_resume_content", { unchanged: true, polished: true, usable: { ...usable, canPolish: false } });
  assert.match(created, /^简历可以使用，可以在预览上方保存或导出。\n提示：版面还空着约 20%.*继续排版/u);
  assert.equal(changed, "本轮修改已完成。请在预览下方接受或拒绝这处修改。\n提示：版面还空着约 20%；有一条要点的最后一行偏短。");
  assert.equal(polished, "版面已重新排过。请在预览下方接受或拒绝这处修改。\n提示：版面还空着约 20%；有一条要点的最后一行偏短。");
  assert.match(same, /^试过了，现有内容排不出更好的版面，简历保持原样。简历可以使用/u);
  assert.equal(said("apply_resume_content", { pending: true, polished: true, usable: undefined, ready: true }),
    "版面已重新排过。请在预览下方接受或拒绝这处修改。");

  const { setLocale } = await import("../src/desktop/renderer/src/i18n/locale.js");
  const { translateSentences } = await import("../src/desktop/renderer/src/i18n/host-sentences.js");
  setLocale("en-US");
  try {
    for (const answer of [created, changed, polished, same]) assert.doesNotMatch(translateSentences(answer), /\p{Script=Han}/u);
  } finally { setLocale("zh-CN"); }
});

// The letter was written after the resume in the same run, and then thrown away with the narration.
test("a letter asked for in the same message is still there after the resume", () => {
  const usable = { hint: "", canPolish: false, missingSkills: [] };
  const answers = (userText: string) => appendResumeRunFeedback({
    userText, state: { ...incompleteState([]), usable },
    messages: [...turn(userText, "apply_resume_content", {}), assistantText("尊敬的招聘负责人：", 4)],
  }).map(text).join("\n");
  assert.match(answers("生成一份简历和一封求职信"), /尊敬的招聘负责人：[\s\S]*简历可以使用/u);
  assert.doesNotMatch(answers("生成一份简历"), /尊敬的招聘负责人/u);
});
