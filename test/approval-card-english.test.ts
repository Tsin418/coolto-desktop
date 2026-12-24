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
const reviewModule = "../src/desktop/renderer/src/agent-tasks/task-review-text.js";
const { approvalFieldValue, approvalItemTitle } = await import(fieldValueModule);
const { appLocale, translate } = await import(localeModule);
const { translateSentences } = await import(sentencesModule);
const { reviewLine } = await import(reviewModule);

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

const task = (input: object) => createAgentTaskApprovalDraft({ input: {
  conversationId: "c", goal: "Weekly review", allowedDomains: ["jobs.example"],
  allowedActions: ["browser.read", "jobs.search", "resume.read", "mail.read", "jd.write"],
  jobCriteria: {}, assetPolicy: {}, answerPolicy: {}, unattended: false,
  expiresAt: "2027-01-05T10:30:00.000Z", ...input,
} } as unknown as AgentTaskProposalView);

test("the card that starts a task is English in English mode", () => {
  const before = appLocale.value;
  appLocale.value = "en-US";
  try {
    for (const input of [
      {}, { allowedDomains: [], allowedActions: ["task.lifecycle"] },
      { jobCriteria: { loopKind: "resume_job_apply", sources: [{ company: "Acme" }, { company: "Beta" }] },
        assetPolicy: { resumeTitle: "General" } },
      { jobCriteria: { loopKind: "mail_app_schedule" }, connectorPolicy: { browserWebmail: true,
        mailConnectionIds: ["m"], pollIntervalMinutes: 15, scheduleMailDirections: ["received", "sent"] } },
      { jobCriteria: { loopKind: "mail_app_schedule" }, connectorPolicy: { pollIntervalMinutes: 240 } },
    ]) {
      const card = task(input);
      const review = card.preview.agentTask!;
      const shown = [
        ...texts(card), ...review.details.map(({ label }) => translate(label)),
        ...[...review.does, ...review.doesNot, ...review.stops,
          ...review.details.map(({ line }) => line)].map(reviewLine),
      ];
      assert.deepEqual(shown.filter((text) => /\p{Script=Han}/u.test(text)), []);
      assert.ok(shown.some((text) => /Jan 5, 2027/u.test(text)), "the end reads as a date");
    }
  } finally { appLocale.value = before; }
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
  assert.match(source("agent-tasks/TaskReview.vue"), /\{\{ reviewLine\(/u);
  const card = source("components/ApprovalCard.vue");
  assert.match(card, /\{\{ translateSentences\(request\.title\) \}\}/u);
  assert.match(source("components/ApprovalItems.vue"), /<strong v-else>\{\{ approvalItemTitle\(item\.title\) \}\}<\/strong>/u);
});
