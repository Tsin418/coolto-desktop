import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { setLocale } from "../src/desktop/renderer/src/i18n/locale.js";
import { loadComponent, mountSfc, registerSfc } from "./support/tracker-sfc.js";

registerSfc(["ExperienceImportResultCard"]);
const Card = await loadComponent("ExperienceImportResultCard");

function shown(savedCount: number, failedCount: number, skippedDuplicateCount: number) {
  const { root, unmount } = mountSfc(Card, {
    artifact: {
      proposalId: "import-1", sourceLabel: "cv.pdf", failedCount, skippedDuplicateCount,
      saved: Array.from({ length: savedCount }, (_, index) => ({
        clientId: `c-${index}`, experienceId: `e-${index}`, title: `Experience ${index}`,
      })),
      createdAt: "2026-12-02T02:00:00.000Z", updatedAt: "2026-12-02T02:00:00.000Z",
    },
  });
  const text = [root.byTag("h3")[0]!.text, root.byClass("experience-import-result-summary")[0]!.text];
  unmount();
  return text;
}

test("the import result card speaks English in English mode", () => {
  setLocale("en-US");
  try {
    assert.deepEqual(shown(3, 0, 0), ["Experiences imported", "3 saved"]);
    assert.deepEqual(shown(2, 1, 4), ["Experiences partly imported", "2 saved · 1 to retry · 4 skipped (possible duplicates)"]);
    assert.deepEqual(shown(0, 1, 0), ["No experiences imported", "0 saved · 1 to retry"]);
  } finally { setLocale("zh-CN"); }
  assert.deepEqual(shown(3, 0, 0), ["经历导入完成", "已入库 3 条"]);
});

test("its two buttons move to a second line when the card is narrow", () => {
  const css = readFileSync("src/desktop/renderer/src/styles/experience-import.css", "utf8");
  const rule = (selector: string) =>
    css.split(`${selector} {`)[1]?.split("}")[0] ?? assert.fail(`no rule for ${selector}`);
  const actions = rule(".experience-import-result-card .approval-actions");
  assert.match(actions, /display:\s*flex/u);
  assert.match(actions, /flex-wrap:\s*wrap/u);
  assert.match(rule(".experience-import-result-card .approval-button"), /max-width:\s*100%/u);
});

test("the three buttons of an approval card move to a second line when the chat is narrow", () => {
  // "Accept and run", "Reject", "Custom response": in fixed columns the last one ran out of the card.
  const css = readFileSync("src/desktop/renderer/src/styles/base-approvals.css", "utf8");
  const actions = css.split("\n.approval-actions {")[1]?.split("}")[0] ?? assert.fail("no rule");
  assert.match(actions, /display:\s*flex/u);
  assert.match(actions, /flex-wrap:\s*wrap/u);
});
