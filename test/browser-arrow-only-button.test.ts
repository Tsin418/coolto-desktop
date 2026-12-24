import assert from "node:assert/strict";
import test from "node:test";

import { drawsArrow, isArrowOnly } from "../src/desktop/main/browser/browser-arrow-icon.js";
import { evaluateClickTarget } from "../src/desktop/main/browser/browser-click-guards.js";
import type { ClickTargetHint } from "../src/desktop/main/browser/browser-click-target.js";

type Point = [number, number];
/** Points along the strokes of an icon, as the page samples them. */
const drawn = (...strokes: Point[][]): Point[] => strokes.flatMap((stroke) => stroke.slice(1).flatMap(([x, y], index) => {
  const [fromX, fromY] = stroke[index]!;
  return Array.from({ length: 21 }, (_, step): Point => [fromX + (x - fromX) * step / 20, fromY + (y - fromY) * step / 20]);
}));

const CHEVRON = drawn([[9, 18], [15, 12], [9, 6]]);
const ARROW = drawn([[5, 12], [19, 12]], [[12, 5], [19, 12], [12, 19]]);
const mirrored = (points: Point[]): Point[] => points.map(([x, y]) => [-x, y]);

test("an arrow or a chevron that points on is told by its drawing", () => {
  assert.equal(drawsArrow(CHEVRON), true);
  assert.equal(drawsArrow(ARROW), true);
});

test("other drawings are not taken for one", () => {
  for (const [name, points] of Object.entries({
    back: mirrored(ARROW),
    up: drawn([[12, 19], [12, 5]], [[5, 12], [12, 5], [19, 12]]),
    down: drawn([[6, 9], [12, 15], [18, 9]]),
    close: drawn([[18, 6], [6, 18]], [[6, 6], [18, 18]]),
    plus: drawn([[5, 12], [19, 12]], [[12, 5], [12, 19]]),
    diamond: drawn([[12, 4], [20, 12], [12, 20], [4, 12], [12, 4]]),
    plane: drawn([[22, 2], [15, 22], [11, 13], [2, 9], [22, 2]]),
  })) assert.equal(drawsArrow(points), false, name);
});

const button = (more: Partial<ClickTargetHint> = {}): ClickTargetHint => ({
  tagName: "BUTTON", type: "button", typeAttribute: "button", role: null, ariaLabel: "", text: "", value: "", name: "",
  id: "", testId: "", title: "", href: "", className: "", download: false, inForm: true, ...more,
});
const IN_FORM = { around: { typed: 3, chosen: 0, gone: false, turns: "" as const } };

test("a button with only an arrow in an application form is left to the user", () => {
  for (const hint of [
    button({ ...IN_FORM, drawing: CHEVRON }),
    button({ ...IN_FORM, icon: "lucide lucide-arrow-right" }),
    button({ ...IN_FORM, icon: "ArrowForwardIcon MuiSvgIcon-root" }),
    button({ ...IN_FORM, text: "arrow_forward" }),
    // Also where the page shows that more steps follow.
    button({ ...IN_FORM, icon: "icon-chevron-right", steps: ["第 1 步，共 3 步"] }),
  ]) {
    const result = evaluateClickTarget(hint);
    assert.equal(result.allow, false, JSON.stringify(hint.icon ?? hint.text));
    assert.match(result.reason ?? "", /自己点/u);
  }
});

test("calendars, carousels, lists, named buttons and pages without questions are as before", () => {
  for (const turns of ["calendar", "pictures", "list"] as const) {
    assert.equal(evaluateClickTarget(button({ around: { typed: 2, chosen: 0, gone: false, turns }, drawing: CHEVRON })).allow, true, turns);
  }
  assert.equal(evaluateClickTarget(button({ around: { typed: 0, chosen: 0, gone: false, turns: "" }, drawing: CHEVRON })).allow, true);
  assert.equal(isArrowOnly(button({ ariaLabel: "展开", icon: "lucide-chevron-right" })), false);
  assert.equal(isArrowOnly(button({ icon: "lucide lucide-chevron-down" })), false);
  assert.equal(isArrowOnly(button({ tagName: "DIV", type: null, typeAttribute: null, drawing: CHEVRON })), false);
});
