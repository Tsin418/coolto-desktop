import assert from "node:assert/strict";
import test, { after } from "node:test";

import { setLocale } from "../src/desktop/renderer/src/i18n/locale.js";
import { translateSentences } from "../src/desktop/renderer/src/i18n/host-sentences.js";
import { ResumeManualEditor } from "../src/resume/draft/manual-editor.js";
import type { ResumeWorkspace } from "../src/resume/workspace/types.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";
import { FixtureResumeCompiler } from "./support/resume-workspace-fixture.js";

after(() => setLocale("zh-CN"));

// A line written from a fact the user added in the chat has no excerpt in the stored experience.
// With one such line in the draft every edit by hand failed: "Every candidate bullet must have
// exactly one evidence binding."
async function withAddedFact(origin: "grounded" | "agent_augmented" = "grounded") {
  const { ready } = await createReadySaveFixture();
  const workspace = structuredClone(ready) as ResumeWorkspace;
  const item = workspace.structure.sections.find((section) => section.type === "experience")!.items[0]!;
  item.bullets.push({ ...structuredClone(item.bullets[0]!), id: "added", text: "带领 3 名同学完成 2 个版本上线" });
  workspace.supplementalEvidence = [{ evidenceId: "supplemental:1", experienceId: "work-1", text: "带领 3 名同学完成 2 个版本上线" }] as never;
  workspace.bulletProvenance = [
    ...item.bullets.slice(0, -1).map((bullet) => ({ bulletId: bullet.id, itemId: item.id, origin: "grounded" as const,
      evidenceIds: ["e"], requirementIds: [], confirmation: "not_required" as const })),
    { bulletId: "added", itemId: item.id, origin, requirementIds: [],
      evidenceIds: origin === "grounded" ? ["supplemental:1"] : [], confirmation: "not_required" as const },
  ];
  const text = (source: ResumeWorkspace, id: string) => source.structure.sections.flatMap((section) => section.items)
    .flatMap((entry) => entry.bullets).find((bullet) => bullet.id === id)!.text;
  const editor = new ResumeManualEditor(new FixtureResumeCompiler());
  return { workspace, text, first: item.bullets[0]!,
    edit: (bulletId: string, value: string) => editor.edit(workspace, { type: "bullet", bulletId }, value) };
}

test("the other lines and the added line itself can be edited by hand", async () => {
  const { workspace, edit, text, first } = await withAddedFact();
  const shorter = first.text.replace(/。$/u, "").slice(0, -1);
  const other = await edit(first.id, shorter);
  assert.equal(text(other, first.id), shorter);
  assert.equal(other.bindings.length, workspace.bindings.length);
  const added = await edit("added", "带 3 名同学按期上线 2 个版本");
  assert.equal(text(added, "added"), "带 3 名同学按期上线 2 个版本");
  assert.equal(added.revision, workspace.revision + 1);
  assert.deepEqual(added.bindings, workspace.bindings);
});

test("a number without a source is refused in plain words, for both kinds of line", async () => {
  const { edit, first } = await withAddedFact();
  for (const id of [first.id, "added"]) {
    const error = await edit(id, "带领 97 名同学完成上线").then(() => undefined, (cause: Error) => cause);
    assert.equal(error?.message, "“97”在你的经历里没有出处，这处修改没有保存。请先在聊天中补充这条事实，或换成经历里已有的数字。");
    setLocale("en-US");
    assert.doesNotMatch(translateSentences(error!.message), /\p{Script=Han}/u);
    setLocale("zh-CN");
  }
});

test("a line without any source record is still refused", async () => {
  const { workspace, edit, first } = await withAddedFact();
  workspace.bulletProvenance = workspace.bulletProvenance!.filter((entry) => entry.bulletId !== "added");
  await assert.rejects(edit(first.id, "使用真实记录整理需求"));
  await assert.rejects(edit("added", "带 3 名同学上线"));
});
