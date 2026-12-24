import assert from "node:assert/strict";
import test from "node:test";

import type { ExperienceDetail } from "../src/api/types.js";
import type * as FormModule from "../src/desktop/renderer/src/experiences/experience-form.js";
import type * as SourcesModule from "../src/desktop/renderer/src/experiences/experience-sources.js";
import { LocalExperienceMaterialCommitter } from "../src/desktop/main/experience-library/experience-material-committer.js";
import { buildExperienceUpdate } from "../src/desktop/main/experience-library/experience-write-mapping.js";
import { setLocale } from "../src/desktop/renderer/src/i18n/locale.js";
import { materialSourceHeading, resumeSourceText, splitMaterialMarkers, stripMaterialMarkers } from "../src/experience/material-content.js";

const load = async <T>(path: string): Promise<T> => await import(path) as T;
const form = await load<typeof FormModule>("../src/desktop/renderer/src/experiences/experience-form.js");
const { experienceSourceLines } = await load<typeof SourcesModule>("../src/desktop/renderer/src/experiences/experience-sources.js");

const print = (letter: string) => `【材料指纹：${letter.repeat(64)}】`;
const IMPORTED = [
  "负责增长。", "", "【材料沉淀：作品集.pdf｜2026-12-20】", "", "【第 1 页】", "【项目背景】", "拉新成本过高。", "",
  "【第 2 页（1/2）】", "搭建了 3 个看板。", "", print("a"), "",
  "【材料沉淀：用户直接补充｜2026-12-24】", "", "【所选原文片段 1】", "每周复盘。", "", print("b"),
].join("\n");
const TEXT = "负责增长。\n\n【项目背景】\n拉新成本过高。\n\n搭建了 3 个看板。\n\n每周复盘。";

// "【材料沉淀：作品集.pdf｜2026-12-20】" and "【第 1 页】" stood in the middle of what the user reads and edits.
test("the text shows no headings of the app; headings of the document itself stay", () => {
  assert.equal(stripMaterialMarkers(IMPORTED), TEXT);
  assert.equal(stripMaterialMarkers("【第 1 页】\n我自己写的。"), "【第 1 页】\n我自己写的。", "nothing was imported here");
});

test("each source is one short line below the text, in the language of the app", () => {
  assert.deepEqual(experienceSourceLines(IMPORTED), ["来源：作品集.pdf，2026-12-20", "来源：对话里的补充，2026-12-24"]);
  assert.deepEqual(experienceSourceLines("自己写的经历"), []);
  setLocale("en-US");
  try {
    assert.deepEqual(experienceSourceLines("【材料沉淀：cv.pdf（本机识别，请核对）｜2026-12-24】"),
      ["Source: cv.pdf, 2026-12-24 (recognized on this computer, please check)"]);
  } finally { setLocale("zh-CN"); }
});

test("an edit keeps the sources and the fingerprints", () => {
  const experience = { currentRevision: { id: "r", content: IMPORTED }, tags: [], startDate: null, endDate: null,
    title: "增长", category: "work", status: "active" } as unknown as ExperienceDetail;
  const draft = form.draftFromExperience(experience);
  assert.equal(draft.content, TEXT);
  const saved = form.toExperienceEditChanges(experience, { ...draft, content: "负责增长和留存。" }).content!;
  assert.equal(stripMaterialMarkers(saved), "负责增长和留存。");
  assert.deepEqual(experienceSourceLines(saved), experienceSourceLines(IMPORTED));
  assert.ok(saved.includes(print("a")) && saved.includes(print("b")));
});

// The assistant sends the text it read back with a new title; moving the headings is no new text.
test("a new title from the assistant makes no new version of an imported text", () => {
  const current = { id: "e", title: "增长", category: "work", tags: [], status: "active", organization: null, role: null,
    location: null, startDate: null, endDate: null, currentRevision: { id: "r", content: IMPORTED } } as unknown as ExperienceDetail;
  const entity = { payload: { currentRevisionId: "r", currentRevision: { revisionNumber: 1 } } } as never;
  const change = (content: string) => buildExperienceUpdate(
    entity, current, { title: "用户增长", content, revisionSource: "app_generated" }, "r-2", "now").localPayload;
  assert.equal(change(TEXT).currentRevisionId, "r");
  assert.equal(change(TEXT).title, "用户增长");
  const rewritten = change("负责增长和留存。");
  assert.equal(rewritten.currentRevisionId, "r-2");
  assert.equal(experienceSourceLines((rewritten.currentRevision as { content: string }).content).length, 2);
});

test("a source whose name has a line break is still one heading", () => {
  const heading = materialSourceHeading({ name: "作品集\n第二版.pdf", date: "2026-12-24" });
  assert.equal(stripMaterialMarkers(`正文。\n\n${heading}\n\n补充。`), "正文。\n\n补充。");
});

// The evidence of a saved resume names places in this text; moving them would lose its bullets.
test("the text a resume is made from keeps its positions", () => {
  assert.equal(resumeSourceText(IMPORTED).indexOf("【材料沉淀："), IMPORTED.indexOf("【材料沉淀："));
  assert.doesNotMatch(resumeSourceText(IMPORTED), /材料指纹/u);
});

test("new material is stored without page names, and the same source is still added once", async () => {
  let content = "负责增长。";
  const committer = new LocalExperienceMaterialCommitter(
    { getExperience: async () => ({ id: "e", title: "增长", currentRevision: { content } }) } as never,
    {
      prepareUpdate: async (_id: string, changes: { content: string }) => ({ id: "p", current: { content }, next: changes }),
      execute: () => { content = `负责增长。\n\n${stored}`; return { experience: { id: "e", title: "增长" } }; },
      discard: () => undefined,
    } as never,
  );
  const stored = `【材料沉淀：表.xlsx｜2026-12-24】\n\n第一页的事。\n\n【销售 2023】\n第二页的事。\n\n${print("c")}`;
  const input = {
    target: { kind: "existing" as const, experienceId: "e" }, sourceHash: "c".repeat(64), sourceLabel: "表.xlsx",
    capturedAt: new Date(2026, 11, 24, 9).toISOString(), numberCount: 0, criticalOutputCount: 0,
    sections: [{ label: "第 1 页", text: "第一页的事。" }, { label: "销售 2023", text: "第二页的事。" }],
  };
  const first = await committer.commit(input);
  assert.equal(first.addedCharacters, stored.length);
  assert.equal(splitMaterialMarkers(content).text, "负责增长。\n\n第一页的事。\n\n【销售 2023】\n第二页的事。");
  assert.equal((await committer.commit(input)).duplicate, true);
});
