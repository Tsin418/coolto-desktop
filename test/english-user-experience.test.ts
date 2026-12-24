import assert from "node:assert/strict";
import test from "node:test";

import { presentAssistantText } from "../src/agent/user-visible-text.js";
import { ApprovalStore } from "../src/approvals/approval-store.js";
import { derivedTitle } from "../src/desktop/main/conversation-title.js";
import { setHostLanguage } from "../src/desktop/main/host-language.js";
import { useApplicationLoopDialog } from "../src/desktop/renderer/src/agent-tasks/use-application-loop-dialog.js";
import { changedExperienceFields } from "../src/desktop/renderer/src/experiences/experience-proposal-view.js";
import { translateSentences } from "../src/desktop/renderer/src/i18n/host-sentences.js";
import { joinWords, setLocale, translate, translateFormat } from "../src/desktop/renderer/src/i18n/locale.js";
import { valueText } from "../src/desktop/renderer/src/preference/preference-form.js";
import type { ExperienceWriteProposal } from "../src/experience/maintenance-types.js";
import { splitRequirementLines } from "../src/jd/requirement-lines.js";
import { resumeRequestIntent } from "../src/jd/resume-request-intent.js";
import { buildJdActionInstruction } from "../src/job-assets/job-action-instruction.js";
import { createPreferenceApprovalDraft } from "../src/preference/approval-draft.js";
import type { PreferenceWriteProposalV1 } from "../src/preference/types.js";
import { noop, openStore } from "./support/tracker-real-store.js";

const { ProfileSyncStore } = await import("../src/desktop/main/profile/profile-sync-store.js");

function english<T>(run: () => T): T {
  setLocale("en-US");
  try { return run(); } finally { setLocale("zh-CN"); }
}

// Two rules were asked for in one message; the second card replaced the first without a word.
test("two different habits prepared together both wait for the user", () => {
  const store = new ApprovalStore();
  const rule = (key: string, value: string) => createPreferenceApprovalDraft({
    id: key, action: "create", current: null, explanation: "",
    next: { key, value, scope: { kind: "global" }, priority: 50, status: "active", source: "explicit_user" },
  } as unknown as PreferenceWriteProposalV1);
  store.create(rule("resume.bullet_style", "concise"), { proposalId: "1" });
  const second = store.create(rule("resume.avoid_terms", "Openfield Health"), { proposalId: "2" });
  assert.equal(second.replaced, undefined);
  assert.equal(store.list().length, 2);
  const again = store.create(rule("resume.avoid_terms", "Other name"), { proposalId: "3" });
  assert.ok(again.replaced, "a new value for the same rule still takes the place of the old card");
  assert.equal(store.list().length, 2);
});

test("internal names in an English answer are replaced by English words", () => {
  const id = "01a29e8d-9ab0-74e6-926d-7ddd5704d711";
  const shown = presentAssistantText(`I used get_resume for ${id} with jdId and call_abcdefgh123.`);
  assert.doesNotMatch(shown, /\p{Script=Han}|get_resume|jdId|01a29e8d|call_/u);
  assert.match(presentAssistantText(`我用 get_resume 读取了 ${id}`), /内部操作.*内部记录/u);
});

test("a chat title ends at a whole word and shows that there was more", () => {
  assert.equal(derivedTitle("Save this material to my experience library as completely as possible. Keep all numbers."),
    "Save this material to my experience library as…");
  assert.equal(derivedTitle("Match my jobs"), "Match my jobs");
  assert.equal(derivedTitle("帮我改简历".repeat(8)), `${"帮我改简历".repeat(8).slice(0, 28)}…`);
});

test("requests for two jobs of the same title at different companies read differently", () => {
  const of = (action: "generate" | "match", company?: string) =>
    english(() => translateSentences(buildJdActionInstruction(action, "Staff Backend Engineer", company)));
  for (const action of ["generate", "match"] as const) {
    assert.match(derivedTitle(of(action, "Larkspur Commerce")), /Larkspur Commerce.*Staff Backend/u);
    assert.doesNotMatch(of(action, "Larkspur Commerce"), /\p{Script=Han}/u);
    assert.doesNotMatch(of(action), /\p{Script=Han}/u);
  }
  assert.equal(resumeRequestIntent(of("generate", "Larkspur Commerce")), "requested");
  assert.equal(buildJdActionInstruction("generate", "后端工程师"), "请为岗位「后端工程师」生成针对性简历。");
});

test("education is described by major and degree, not by organization and role", () => {
  const next = {
    category: "education", title: "University of Washington", organization: "Computer Science", role: "M.S.",
    location: null, startDate: "2020-09", endDate: "2022-06", tags: [], content: "", status: "active", revisionHash: "1",
  };
  const proposal = { kind: "create", current: null, next } as unknown as ExperienceWriteProposal;
  const labels = english(() => changedExperienceFields(proposal).map(({ label, after }) => `${label}: ${after}`));
  assert.ok(labels.includes("Major: Computer Science"), labels.join("; "));
  assert.ok(labels.includes("Degree: M.S."), labels.join("; "));
  assert.equal(english(() => translate("专业")), "Major");
});

test("headings that English job posts use are not taken for requirements", () => {
  const lines = splitRequirementLines([
    "What you will do", "- Own services", "What we look for", "- 8+ years of backend work",
    "Who we're looking for", "- A calm writer", "Your background", "- Go or Java",
    "Preferred", "- Kafka", "Why join us", "- Free lunch", "Pay range", "- $200,000",
  ].join("\n"));
  assert.deepEqual(lines, {
    required: ["Own services", "8+ years of backend work", "A calm writer", "Go or Java"], preferred: ["Kafka"],
  });
});

test("a new profile starts in the language of the app", async () => {
  for (const language of ["en-US", "zh-CN"] as const) {
    setHostLanguage(language);
    try {
      const store = new ProfileSyncStore(`user-${language}`, await openStore(), noop);
      assert.equal((await store.getUserProfile()).preferredLanguage, language);
    } finally { setHostLanguage("zh-CN"); }
  }
});

test("reasons the main process gives for a refused action are English, names included", () => {
  const shown = (text: string) => english(() => translateSentences(text));
  for (const text of [
    "另一个对话正在回复，请等待完成或先停止", "Agent 回复期间不能更换附件", "对话暂时无法删除，请稍后重试",
    "经历已达上限 500 条，请先归档或删除后再新增。", "第 2 轮面试已存在", "请先接受或拒绝当前 AI 修改",
    "投递文件为空：Resume 2026.pdf", "简历已变化到修订 9，请重新调整版面",
    "你刚才改过这份简历，助手这次的修改没有写进去，你的改动都在。想让助手接着改，再发一次就行。",
  ]) assert.doesNotMatch(shown(text), /[\p{Script=Han}，。：；（）]/u, text);
  assert.equal(shown("投递文件为空：Resume 2026.pdf"), "The file is empty: Resume 2026.pdf");
  assert.equal(shown("用户原始简历“我的简历”的本地文件已缺失"), "The file of the original resume “我的简历” is missing");
});

test("short values, labels and proposed task goals use the punctuation of the language", () => {
  assert.equal(english(() => joinWords(["Sent", "Received"])), "Sent, Received");
  assert.equal(joinWords(["发件", "收件"]), "发件、收件");
  assert.equal(english(() => valueText(["Openfield Health", "Acme"])), "Openfield Health, Acme");
  assert.equal(english(() => translateFormat("{action}？", { action: "Move to Rejected" })), "Move to Rejected?");
  const api = {} as never;
  const goal = (kind: "follow_up" | "briefing") => english(() => useApplicationLoopDialog({
    api, conversationId: "c", interviews: [], kind, started: noop,
    application: { companyName: "Larkspur", roleName: "Engineer" } as never,
  }).form.goal);
  assert.equal(goal("follow_up"), "Follow up on the Engineer application at Larkspur");
  assert.equal(goal("briefing"), "Prepare a brief for the Engineer interview at Larkspur");
});
