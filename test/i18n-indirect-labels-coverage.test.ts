import assert from "node:assert/strict";
import test from "node:test";

import { setLocale, translate } from "../src/desktop/renderer/src/i18n/locale.js";
import { hostTexts, rendererTexts } from "./support/renderer-text.js";

// i18n-en-catalog-coverage checks literals written inside $t(...)/translate(...). Many labels
// reach those calls through a variable (a list of fields, a status map, a thrown error), and
// nothing noticed when they had no English entry: "姓名" stayed Chinese in the English form.

/** Sample résumé content, demo data and glyph probes: content, not interface text. */
const NOT_INTERFACE = /^onboarding\/onboarding-sample-|^lib\/demo|-qa\/|^resume-renderer\//u;

/** What a button sends or drafts for the user, which the Agent reads, and text that is only compared. */
const AGENT_TEXT_OWNER = /^(?:prompt|draft|sectionLabel|\w*PROMPT|(?:\w+\.)*send|[\w?.]+\.(?:startsWith|includes))$/u;
const AGENT_TEXT = new Set([
  "下一次岗位投递",
  // Goals of the tasks the loop dialogs start.
  "复盘我的投递数据，提出下一阶段可确认的求职策略",
  "识别求职邮件中的截止日期、待办与风险，并生成确认项",
  "识别求职邮件，并把确认后的面试安排写入 App 日程",
]);

const texts = rendererTexts(NOT_INTERFACE).filter(({ text, owner }) =>
  !AGENT_TEXT_OWNER.test(owner) && !AGENT_TEXT.has(text) && !text.includes("{}"));

test("every Chinese label in the renderer has an English entry, however it reaches the screen", () => {
  assert.ok(texts.length > 900, `the scanner found only ${texts.length} labels`);
  setLocale("en-US");
  try {
    const missing = texts.filter(({ text, raw }) => !raw && translate(text) === text)
      .map(({ text, at }) => `${at} ${JSON.stringify(text)}`);
    assert.deepEqual(missing, []);
  } finally { setLocale("zh-CN"); }
});

test("no Chinese is written straight into the markup, where it cannot be translated", () => {
  const raw = texts.filter((item) => item.raw).map(({ text, at }) => `${at} ${JSON.stringify(text)}`);
  assert.deepEqual(raw, []);
});

/** Files of the main process that word the approval cards the user decides on. */
const APPROVAL_CARDS = [
  "src/agent-task/answer-vault-approval.ts",
  "src/agent-task/loop-reminder-approval.ts",
  "src/agent-task/submission-approval.ts",
  "src/browser/write-access-approval.ts",
  "src/desktop/main/agent-task/agent-task-approval.ts",
  "src/experience/maintenance-approval.ts",
  "src/import/approval-draft.ts",
  "src/inbox-signals/inbox-action-approval.ts",
  "src/inbox-signals/mail-update-approval.ts",
  "src/inbox-signals/tracker-chat-approval.ts",
  "src/jd/approval-draft.ts",
  "src/preference/approval-draft.ts",
  "src/profile/approval-draft.ts",
  "src/resume/confirmation/augmented-approval.ts",
  "src/resume/export/approval-draft.ts",
  "src/resume/material/experience-sync-approval.ts",
  "src/resume/material/unverified-fact-approval.ts",
  "src/resume/save/approval-draft.ts",
  "src/resume/strategy/choice-approval.ts",
  "src/tracker/application-record-approval.ts",
];
/** Values are shown as they are, because most of them are the user's own data; the rest is for the Agent. */
const NOT_CARD_LABEL = /^(?:value|Error|summary|target|labels|"[a-z_]+\.[\w.]+"|)$/u;

test("approval cards have English titles, descriptions, labels and warnings", () => {
  const labels = APPROVAL_CARDS.flatMap(hostTexts)
    .filter(({ text, owner }) => !NOT_CARD_LABEL.test(owner) && !text.includes("{}"));
  assert.ok(labels.length > 100, `the scanner found only ${labels.length} labels`);
  setLocale("en-US");
  try {
    assert.deepEqual(labels.filter(({ text }) => translate(text) === text)
      .map(({ text, at }) => `${at} ${JSON.stringify(text)}`), []);
  } finally { setLocale("zh-CN"); }
});

// "页面操作已完成" stayed Chinese under "Recent activity" in the English browser window.
test("what the browser window says about a running task has an English entry", () => {
  const labels = hostTexts("src/browser/browser-agent-projection.ts").filter(({ text }) => !text.includes("{}"));
  assert.ok(labels.length > 40, `the scanner found only ${labels.length} labels`);
  setLocale("en-US");
  try {
    assert.deepEqual(labels.filter(({ text }) => translate(text) === text)
      .map(({ text, at }) => `${at} ${JSON.stringify(text)}`), []);
  } finally { setLocale("zh-CN"); }
});
