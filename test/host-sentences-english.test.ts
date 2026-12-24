import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import type { AgentMessage } from "@earendil-works/pi-agent-core";

import { resumeGapDescription } from "../src/desktop/main/resume-gap-description.js";
import { appendResumeRunFeedback } from "../src/desktop/main/resume-run-feedback.js";
import { STOP_APPLICATION_NOTICE } from "../src/desktop/main/resume-strategy-continuation.js";
import { setLocale } from "../src/desktop/renderer/src/i18n/locale.js";
import { translateSentences } from "../src/desktop/renderer/src/i18n/host-sentences.js";
import {
  buildAnalyzeJdPageInstruction, buildInterviewQuestionsInstruction, buildJdActionInstruction,
} from "../src/job-assets/job-action-instruction.js";
import { buildMatchReportResumeInstruction } from "../src/job-assets/match-report-resume-instruction.js";
import { resumeBlockedReason } from "../src/resume/workspace/blocked-reason.js";
import {
  followUpMaterialQuestion, initialMaterialQuestion, scenarioMaterialQuestion,
} from "../src/resume/workspace/material-question.js";

const HAN = /\p{Script=Han}/u;

function english(text: string): string {
  setLocale("en-US");
  try { return translateSentences(text); } finally { setLocale("zh-CN"); }
}

function assertEnglish(text: string): void {
  assert.match(text, HAN, "the check needs a Chinese original");
  assert.doesNotMatch(english(text), HAN, text);
}

const CODES = [
  "bullet_tail_too_short", "page_underfilled", "page_overflow", "critical_skill_evidence_missing",
  "supplemental_evidence_not_integrated", "bullet_count_too_low", "item_empty",
  "item_line_budget_shortfall", "augmented_confirmation_pending", "unknown",
];

test("what the host says after a resume run is English in English mode", () => {
  const messages = (toolError: boolean): AgentMessage[] => [
    { role: "user", content: "file", timestamp: 1 },
    { role: "assistant", content: [{ type: "toolCall", id: "1", name: "add_resume_material", arguments: {} }],
      timestamp: 2, usage: { cost: {} } },
    { role: "toolResult", toolName: "add_resume_material", toolCallId: "1", isError: toolError,
      content: [], details: toolError ? {} : { addedEvidence: [1] }, timestamp: 3 },
  ] as unknown as AgentMessage[];
  const said = new Set<string>();
  for (const toolError of [true, false]) for (const userText of ["附件", "没有更多材料了", "改一下"]) {
    for (const state of [
      { ready: true, violationCodes: [], blockerCodes: [] },
      { ready: true, violationCodes: [], blockerCodes: [], warningCodes: ["critical_skill_evidence_missing"] },
      { ready: true, violationCodes: [], blockerCodes: [], targetingQuality: "limited" as const },
      { ready: false, violationCodes: CODES, blockerCodes: [], usableBelowStandard: true },
      { ready: false, violationCodes: CODES, blockerCodes: [], usableBelowStandard: true,
        belowStandard: "内容还没写满一页、有的经历写得太少、有要点的最后一行太短" },
      { ready: true, violationCodes: [], blockerCodes: [], contactUpdated: true, unchanged: true },
    ]) {
      const last = appendResumeRunFeedback({ messages: messages(toolError), userText, state }).at(-1);
      if (last?.role === "assistant" && last.content[0]?.type === "text") said.add(last.content[0].text);
    }
  }
  assert.ok(said.size >= 8, String(said.size));
  for (const text of said) assertEnglish(text);
  for (const code of CODES) assertEnglish(resumeGapDescription({ violationCodes: [code], blockerCodes: [] }));
});

test("why a stopped draft cannot be used, and the questions about it, are English", () => {
  for (const code of CODES) for (const noMoreMaterial of [true, false]) {
    const blocked = resumeBlockedReason({ blockers: [{ code }], violations: [], pendingChange: false, noMoreMaterial })!;
    assertEnglish(`目前${blocked.reason}，暂时不能保存或导出。${blocked.nextStep}`);
  }
  assertEnglish(followUpMaterialQuestion());
  assertEnglish(initialMaterialQuestion("Which numbers did you improve?"));
  assertEnglish(scenarioMaterialQuestion(["Ran an A/B test"]));
  assertEnglish(STOP_APPLICATION_NOTICE);
});

test("every fixed sentence of these files has English", () => {
  for (const file of ["resume-boundary-response", "resume-strategy-continuation", "agent-runtime-prompt", "jd-continuation"]) {
    const code = readFileSync(`src/desktop/main/${file}.ts`, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gmu, "")
      // Instructions for the model stay Chinese.
      .replace(/wrapInternalPrompt\([\s\S]*?\n {2}\);/gu, "").replace(/summary: `AI 修改[^\n]*/u, "");
    for (const [, text] of code.matchAll(/["`]([^"`\n]*\p{Script=Han}[^"`\n]*)["`]/gu)) {
      if (text!.includes("${shortfall") || text!.includes("${blocked")) continue; // Checked above.
      assertEnglish(text!.replace(/\$\{[^}]*\}/gu, "Resume 1"));
    }
  }
});

test("requests behind a button are sent in the language of the app", () => {
  for (const text of [
    buildJdActionInstruction("generate", "Engineer"), buildJdActionInstruction("match", "Engineer"),
    buildInterviewQuestionsInstruction("Engineer"), buildInterviewQuestionsInstruction("Engineer", "Acme"),
    buildMatchReportResumeInstruction("Engineer"), buildAnalyzeJdPageInstruction("Engineer", "https://a.example/1"),
  ]) assertEnglish(text);
  assert.equal(english(buildInterviewQuestionsInstruction("前端工程师", "字节")),
    "Prepare interview questions and answer points based on my experience and the job “前端工程师” at “字节”.");
  const page = readFileSync("src/desktop/renderer/src/app/empty-state-suggestions.ts", "utf8") +
    readFileSync("src/desktop/renderer/src/app/home-actions.ts", "utf8") +
    readFileSync("src/desktop/renderer/src/app/AppChatWorkspace.vue", "utf8");
  for (const [, text] of page.matchAll(/(?:prompt|draft): "([^"]+)"|(?:sendRequest\(|(?:PROMPT|REQUEST) = )"([^"]+)"/gu)) {
    if (text) assertEnglish(text);
  }
});

test("an answer the model wrote in Chinese is not touched", () => {
  const answer = "本轮修改已完成。我把第二段经历改得更具体了。";
  assert.equal(english(answer), answer);
  assert.equal(translateSentences("本轮修改已完成。"), "本轮修改已完成。", "Chinese mode");
});
