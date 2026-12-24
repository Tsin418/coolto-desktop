import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { artifactsWithCurrentNames } from "../src/desktop/renderer/src/resume-workspace/artifacts-with-current-names.js";
import type { ResumeDraftArtifactReference } from "../src/resume/draft/types.js";

const card = (artifactId: string, title: string) => ({ artifactId, title, revision: 3 }) as unknown as ResumeDraftArtifactReference;

test("a renamed resume has its new name on the card in the chat", () => {
  const cards = [card("a", "旧名字"), card("b", "另一份"), card("deleted", "已删除的草稿")];
  const shown = artifactsWithCurrentNames(cards, [{ artifactId: "a", title: "新名字" }, { artifactId: "b", title: "另一份" }]);
  assert.deepEqual(shown.map(({ title }) => title), ["新名字", "另一份", "已删除的草稿"]);
  assert.equal(shown[0]!.revision, 3);
  assert.equal(cards[0]!.title, "旧名字", "the chat itself stays as it was");
});

test("both places of the card in the chat use it", async () => {
  const view = await readFile("src/desktop/renderer/src/app/AppChatWorkspace.vue", "utf8");
  assert.equal(view.match(/<MessageCards/gu)?.length, 2);
  assert.doesNotMatch(view, /resumeArtifacts/u);
  const cards = await readFile("src/desktop/renderer/src/app/MessageCards.vue", "utf8");
  assert.match(cards, /resumes = computed\(\(\) => artifactsWithCurrentNames\(/u);
});
