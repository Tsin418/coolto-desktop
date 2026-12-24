import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import type { ApprovalDraft } from "../src/approvals/types.js";
import { createAgentTaskApprovalDraft } from "../src/desktop/main/agent-task/agent-task-approval.js";
import type { AgentTaskProposalView } from "../src/desktop/shared/types.js";
import { createExperienceImportApprovalDraft } from "../src/import/approval-draft.js";
import { createProfileUpdateApprovalDraft } from "../src/profile/approval-draft.js";

// Non-literal specifiers keep these renderer modules out of the Node type check.
const fieldValueModule = "../src/desktop/renderer/src/app/approval-field-value.js";
const localeModule = "../src/desktop/renderer/src/i18n/locale.js";
const sentencesModule = "../src/desktop/renderer/src/i18n/host-sentences.js";
const { approvalFieldValue, approvalItemTitle } = await import(fieldValueModule);
const { appLocale, translate } = await import(localeModule);
const { translateSentences } = await import(sentencesModule);

function texts(draft: ApprovalDraft): string[] {
  const field = (item: { label: string; value: string }) =>
    `${translate(item.label)}: ${approvalFieldValue(item)}`;
  return [
    translateSentences(draft.title), translate(draft.description),
    ...draft.preview.summary.map(field),
    ...(draft.preview.items ?? []).flatMap((item) =>
      [item.id ? item.title : approvalItemTitle(item.title), ...(item.fields ?? []).map(field)]),
    ...(draft.preview.warnings ?? []).map((item) => translate(item)),
  ];
}

function inEnglish(draft: ApprovalDraft): string[] {
  const before = appLocale.value;
  appLocale.value = "en-US";
  try {
    const shown = texts(draft);
    assert.deepEqual(shown.filter((text) => /\p{Script=Han}/u.test(text)), []);
    return shown;
  } finally { appLocale.value = before; }
}

const ALL_ACTIONS = [
  "browser.read", "browser.control", "browser.write", "browser.submit", "browser.download",
  "browser.review", "task.lifecycle", "jobs.search", "jobs.evaluate", "tracker.application.read",
  "tracker.application.create", "tracker.application.update", "tracker.interview.update",
  "resume.read", "jd.read", "jd.write", "experience.read", "application.loop.read",
  "follow_up.write", "briefing.write", "strategy.read", "strategy.write", "risk.write",
  "reminder.prepare", "mail.read", "mail.classify", "answers.read", "answers.prepare", "unknown",
];

const task = (input: object) => createAgentTaskApprovalDraft({ input: {
  conversationId: "c", goal: "Weekly review", allowedDomains: [], allowedActions: ALL_ACTIONS,
  jobCriteria: {}, assetPolicy: {}, answerPolicy: {}, unattended: false,
  expiresAt: "2027-01-05T10:30:00.000Z", ...input,
} } as unknown as AgentTaskProposalView);

test("the card that gives a task its access is English in English mode", () => {
  for (const loopKind of ["application_strategy", "risk_deadline_watch", "application_follow_up", "interview_briefing"]) {
    const shown = inEnglish(task({ jobCriteria: { loopKind }, connectorPolicy: { browserWebmail: true } }));
    assert.ok(shown.some((text) => text.startsWith("Valid until: ") && !text.includes("T10:30")),
      "the end of the access reads as a date, not as a stored value");
  }
  inEnglish(task({ assetPolicy: { submissionMode: "confirm_each", resumeTitle: "General" } }));
  inEnglish(task({ connectorPolicy: { appSchedule: true, scheduleMailDirections: ["received", "sent"] } }));
  inEnglish(task({ connectorPolicy: { appSchedule: true } }));
});

const profile = {
  currentTitle: null, currentCompany: null, yearsOfExperience: null, careerStage: null,
  preferredLanguage: null, resumeStyle: null, careerTargets: [], entityVersion: 1,
};

test("the card for a profile change is English in English mode and shows no stored codes", () => {
  const next = {
    ...profile, currentTitle: "Backend engineer", yearsOfExperience: 1, careerStage: "mid_career",
    preferredLanguage: "zh-CN", resumeStyle: "standard",
    careerTargets: [{ role: "Backend engineer", industries: ["Retail"], locations: ["Berlin"], isPrimary: true }],
  };
  const shown = inEnglish(createProfileUpdateApprovalDraft(
    { id: "p", kind: "update", current: profile, next } as never)).join("\n");
  assert.match(shown, /Fields to update: 3$/mu);
  assert.match(shown, /Primary: Backend engineer · Retail · Berlin/u);
  assert.match(shown, /Backend engineer · 1 year · /u);
  assert.doesNotMatch(shown, /mid_career|zh-CN|standard$/mu);
});

test("the card for an import is English in English mode, and names stay as written", () => {
  const candidates = [1, 2].map((id) => ({
    selected: true, candidate: { clientId: `c${id}`, title: `Project ${id}`, content: "Text", category: "project" },
  }));
  const draft = (items: object[], profileFields: object[] = []) => createExperienceImportApprovalDraft(
    { id: "p", sourceType: "text", candidates: items, profileFields } as never);
  assert.match(inEnglish(draft(candidates))[0]!, /\b2\b/u);
  assert.match(inEnglish(draft(candidates, [{ field: "phone" }]))[0]!, /^Profile.*\b2\b/u);
});

test("both cards show their texts through the same translation", () => {
  const source = (path: string) => readFileSync(new URL(`../src/desktop/renderer/src/${path}`, import.meta.url), "utf8");
  const panel = source("agent-tasks/DelegationPanel.vue");
  assert.match(panel, /<dd>\{\{ approvalFieldValue\(field\) \}\}<\/dd>/u);
  const card = source("components/ApprovalCard.vue");
  assert.match(card, /\{\{ translateSentences\(request\.title\) \}\}/u);
  assert.match(source("components/ApprovalItems.vue"), /<strong v-else>\{\{ approvalItemTitle\(item\.title\) \}\}<\/strong>/u);
});
