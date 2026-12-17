import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import type { ApprovalManager } from "../src/approvals/approval-manager.js";
import { JdProposalStore } from "../src/jd/proposal-store.js";
import { createResumePdfExportApprovalDraft } from "../src/resume/export/approval-draft.js";
import type { ResumePdfExportApprovalPayload } from "../src/resume/export/types.js";
import { createResumeSaveApprovalDraft } from "../src/resume/save/approval-draft.js";
import type { ResumeSaveApprovalPayload } from "../src/resume/save/types.js";
import { createPrepareJdImportTool } from "../src/tools/prepare-jd-import.js";

// The open-source desktop build is local-only: copy may mention the cloud only to say it is not used.
const renderer = "src/desktop/renderer/src";
const CHECKED_FILES = [
  "src/tools/prepare-jd-import.ts",
  "src/resume/save/approval-draft.ts",
  "src/resume/export/approval-draft.ts",
  `${renderer}/components/ProfileSyncBanner.vue`,
  `${renderer}/components/ProfileDialog.vue`,
  `${renderer}/components/ToolActivity.vue`,
  `${renderer}/components/MailConnectionsSettings.vue`,
  `${renderer}/material/MaterialLibraryList.vue`,
  `${renderer}/material/MaterialDetailPanel.vue`,
  `${renderer}/agent-tasks/loop-select-options.ts`,
  `${renderer}/agent-tasks/LoopDelegationReview.vue`,
  `${renderer}/agent-tasks/AgentTaskInspector.vue`,
  `${renderer}/i18n/catalog-approval-drafts.ts`,
  `${renderer}/i18n/catalog-loops.ts`,
  `${renderer}/i18n/catalog-material.ts`,
  `${renderer}/i18n/catalog-profile-preference.ts`,
  `${renderer}/i18n/catalog-settings-repository.ts`,
];
// Mirrors JobRepositoryResumeDetail.vue copy, which is outside this change.
const KNOWN_ELSEWHERE = new Set([
  "需要 active 且质量通过的云端简历",
  "Requires an active cloud resume that passed the quality check",
]);

/** The sentence around `at`, bounded by sentence punctuation, quotes or a line break. */
function sentenceAt(text: string, at: number): string {
  const boundary = /[。；！？.;\n"'`]/u;
  let start = at;
  while (start > 0 && !boundary.test(text[start - 1]!)) start -= 1;
  let end = at;
  while (end < text.length && !boundary.test(text[end]!)) end += 1;
  return text.slice(start, end).trim();
}

function cloudSentences(text: string, word: RegExp): string[] {
  return [...text.matchAll(word)].map((match) => sentenceAt(text, match.index!));
}

test("changed copy mentions the cloud only to say the build does not connect to it", () => {
  const offenders: string[] = [];
  for (const file of CHECKED_FILES) {
    const text = readFileSync(file, "utf8");
    for (const sentence of cloudSentences(text, /云端/gu)) {
      if (!/不连接/u.test(sentence) && !KNOWN_ELSEWHERE.has(sentence)) offenders.push(`${file}: ${sentence}`);
    }
    for (const sentence of cloudSentences(text, /\bcloud\b/giu)) {
      if (!/does not connect/u.test(sentence) && !KNOWN_ELSEWHERE.has(sentence)) {
        offenders.push(`${file}: ${sentence}`);
      }
    }
  }
  assert.deepEqual(offenders, []);
});

test("resume save, PDF export and JD import copy describe the local library", () => {
  const save = (mode: "new_resume" | "replace_resume") => createResumeSaveApprovalDraft({
    mode, candidateId: "c", title: "t", targetRole: null, resumeId: "r",
    observation: { bullets: [], used_height_px: 1, available_height_px: 1, template_id: "resume-standard", profile_version: "v" },
  } as unknown as ResumeSaveApprovalPayload);
  const replace = save("replace_resume");
  assert.equal(replace.title, "覆盖本机简历");
  assert.match(replace.description, /本机简历库/u);
  assert.equal(replace.preview.items?.[0]?.title, "将影响的本机简历库");
  assert.deepEqual(replace.preview.warnings, ["本机 contentHash 在审批期间变化时，保存会失败并要求重新确认。"]);
  const exported = createResumePdfExportApprovalDraft({
    source: "published", resumeId: "r", title: "t", suggestedFilename: "t.pdf",
    compileResult: { bullets: [], pageCount: 1, usageRatio: 0.9 },
  } as unknown as ResumePdfExportApprovalPayload);
  const source = exported.preview.summary.find((field) => field.label === "来源");
  assert.equal(source?.value, "本机简历库中的正式文档");
  const tool = createPrepareJdImportTool(new JdProposalStore(), {} as ApprovalManager);
  assert.match(tool.description, /用户接受前不会写入本机 JD 库/u);
  for (const text of [JSON.stringify(save("new_resume")), JSON.stringify(replace), JSON.stringify(exported), tool.description]) {
    assert.doesNotMatch(text, /云端/u);
  }
});
