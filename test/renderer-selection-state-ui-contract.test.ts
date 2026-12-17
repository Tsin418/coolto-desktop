import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Local form state (typed text, rename input, composer picks) must not survive
// a switch to another selected record: each panel is keyed by the record id.
async function source(path: string): Promise<string> {
  return readFile(new URL(`../src/desktop/renderer/src/${path}`, import.meta.url), "utf8");
}

test("material OCR correction and relation composer reset when another material is selected", async () => {
  const panel = await source("material/MaterialDetailPanel.vue");
  assert.match(panel, /<MaterialOcrReview\b[^>]*?:key="material\.materialId"/u);
  assert.match(panel, /<MaterialRelationComposer\b[^>]*?:key="material\.materialId"/u);
});

test("delivery file rename state resets when another delivery file is selected", async () => {
  const view = await source("components/JobRepositoryMasterDetail.vue");
  assert.match(view, /<DeliveryResumeFileDetail\b[^>]*?:key="selectedDelivery\.id"/u);
});

test("the Experience editor is keyed by the experience it edits, not by the list selection", async () => {
  const view = await source("components/ExperienceLibraryView.vue");
  const editor = view.match(/<ExperienceEditor\b[^>]*>/u)?.[0] ?? "";
  assert.match(editor, /:key="[^"]*maintenance\.editorExperienceId\.value/u);
  assert.doesNotMatch(editor, /:key="[^"]*page\.selectedId/u);
});

test("a late submission receipt of another application is not shown", async () => {
  const shell = await source("components/ApplicationDetailShell.vue");
  assert.match(shell, /submissionReceipt\.value = undefined;\s*void tracker\.load\(id\)/u);
  assert.match(shell, /\.then\(\(value\) => \{\s*if \(props\.application\.id === id\) submissionReceipt\.value = value;/u);
});
