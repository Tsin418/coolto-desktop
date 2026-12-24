import assert from "node:assert/strict";
import test from "node:test";

import { createExperienceImportApprovalDraft } from "../src/import/approval-draft.js";
import { translateSentences } from "../src/desktop/renderer/src/i18n/host-sentences.js";
import { knownTexts, setLocale } from "../src/desktop/renderer/src/i18n/locale.js";
import { ExperienceImportProposalStore } from "../src/import/proposal-store.js";

test("import approval copy says the write stays local", () => {
  const proposal = new ExperienceImportProposalStore()
    .create("text", [{ category: "project", title: "A", content: "a" }], []);
  const { description } = createExperienceImportApprovalDraft(proposal);
  assert.match(description, /本机经历库/u);
  assert.doesNotMatch(description, /上传云端|同步队列自动上传/u);
  // The app is local only, so there is no cloud to mention, in either language.
  assert.doesNotMatch(description, /云/u);
  assert.match(knownTexts()[description] ?? "", /on this computer/u);
  assert.doesNotMatch(knownTexts()[description] ?? "", /cloud/iu);
});

const work = { category: "work" as const, title: "后端开发工程师", content: "a" };
const draftOf = (inputs: Array<typeof work>, duplicates: number[]) =>
  createExperienceImportApprovalDraft(new ExperienceImportProposalStore().create("file", inputs,
    duplicates.map((candidateIndex) => ({ candidateIndex, existing: { id: "e-1", title: "后端开发工程师" } }))));

// A second import of the same file asked to "写入 0 条经历" and called the box one cannot tick a default.
test("an import with nothing new says so", () => {
  const draft = draftOf([work], [0]);
  assert.equal(draft.title, "这些经历已在我的经历里");
  assert.match(draft.description, /没有新的经历/u);
  assert.equal(draft.preview.items?.[0]?.warning, "已跳过：我的经历里已有“后端开发工程师”，类别、组织、角色和时间都相同");
  assert.equal(draftOf([work, work], [0]).title, "写入 1 条经历");
});

test("every text the import card puts together has English", () => {
  setLocale("en-US");
  try {
    const withProfile = createExperienceImportApprovalDraft(new ExperienceImportProposalStore().create("text", [work], [], "", [{
      field: "fullName", currentValue: null, proposedValue: "张三", selectedByDefault: true, confidence: "high",
    }]));
    for (const draft of [draftOf([work], [0]), draftOf([work, work], [0]), draftOf([work], []), withProfile]) {
      const texts = [draft.title, draft.description, ...draft.preview.items!.flatMap((item) => item.warning ?? [])];
      for (const text of texts) {
        assert.doesNotMatch(translateSentences(text).replaceAll("后端开发工程师", ""), /\p{Script=Han}/u, text);
      }
    }
  } finally { setLocale("zh-CN"); }
});
