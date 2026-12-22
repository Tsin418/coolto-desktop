import assert from "node:assert/strict";
import test from "node:test";

import { buildOverlayInjectScript } from "../src/desktop/main/browser/browser-overlay-scripts.js";

interface Box { left: number; top: number; width: number; height: number }
const edges = (box: Box) => ({ ...box, right: box.left + box.width, bottom: box.top + box.height });
const covers = (a: Box, b: Box) => {
  const [x, y] = [edges(a), edges(b)];
  return x.left < y.right && y.left < x.right && x.top < y.bottom && y.top < x.bottom;
};
const element = (box: Box, extra: object = {}) => ({
  isConnected: true, getBoundingClientRect: () => edges(box), ...extra,
});
const BADGE = { width: 178, height: 40 };

/** Runs the overlay's own layout code; only the page around it is a stand-in. */
function layout(input: {
  viewport: { width: number; height: number };
  reviewed: Array<Box & { type?: string; label?: Box }>;
  otherControls?: Box[];
}): Array<Box & { hidden: boolean }> {
  const script = buildOverlayInjectScript([], "zh-CN");
  const start = script.indexOf("state.entries = entries;");
  const end = script.indexOf("const scheduleRelayout");
  assert.ok(start > 0 && end > start);
  const entries = input.reviewed.map((box, index) => ({
    record: { fillId: String(index), elementType: box.type ?? "input" },
    element: element(box, { labels: box.label ? [element(box.label)] : [] }),
    badge: { offsetWidth: BADGE.width, offsetHeight: BADGE.height, hidden: false, style: {} as Record<string, string> },
  }));
  Function("entries", "state", "toolbar", "document", "window", "findField", "isCheckable",
    `${script.slice(start, end)}\nrelayout();`)(
    entries, {}, element({ left: 0, top: 0, width: input.viewport.width, height: 52 }),
    {
      documentElement: { clientWidth: input.viewport.width, clientHeight: input.viewport.height },
      querySelectorAll: () => [...input.reviewed, ...input.otherControls ?? []].map((box) => element(box)),
    },
    { scrollX: 0, scrollY: 0 }, (id: string) => entries[Number(id)]!.element,
    (record: { elementType: string }) => ["checkbox", "radio"].includes(record.elementType),
  );
  return entries.map(({ badge }) => ({
    ...BADGE, left: parseFloat(badge.style.left!), top: parseFloat(badge.style.top!), hidden: badge.hidden,
  }));
}

// Measured on the tour's page: 姓名 | 简历联系邮箱 above 所在地 | 测试简历 (an uploaded file).
const NAME = { left: 228, top: 260, width: 403, height: 43 };
const EMAIL = { left: 649, top: 260, width: 403, height: 43 };
const PLACE = { left: 228, top: 354, width: 403, height: 48 };
const RESUME = { left: 649, top: 349, width: 403, height: 53 };

test("review buttons never cover a value on a two-column form", () => {
  for (const width of [1280, 1100, 860]) {
    const shift = (box: Box) => ({ ...box, left: box.left - (1280 - width) / 2 });
    const reviewed = [NAME, EMAIL, PLACE].map(shift);
    const badges = layout({ viewport: { width, height: 790 }, reviewed, otherControls: [shift(RESUME)] });
    for (const badge of badges) {
      assert.equal(badge.hidden, false);
      assert.ok(badge.left >= 0 && badge.left + badge.width <= width, `inside at ${width}`);
      for (const value of [...reviewed, shift(RESUME)]) {
        assert.equal(covers(badge, value), false, `${JSON.stringify(badge)} hides a value at ${width}`);
      }
    }
    badges.forEach((badge, index) => badges.slice(index + 1).forEach((other) =>
      assert.equal(covers(badge, other), false, `two sets of buttons overlap at ${width}`)));
  }
});

test("buttons stay beside the field when nothing is in the way", () => {
  const field = { left: 100, top: 300, width: 400, height: 40 };
  const [badge] = layout({ viewport: { width: 1280, height: 790 }, reviewed: [field] });
  assert.deepEqual([badge!.left, badge!.top], [506, 300]);
});

test("a full-width field near the top gets its buttons below the review bar", () => {
  const field = { left: 10, top: 60, width: 780, height: 40 };
  const [badge] = layout({ viewport: { width: 800, height: 600 }, reviewed: [field] });
  assert.equal(covers(badge!, field), false);
  assert.ok(badge!.top >= 52, "the bar would cover the buttons");
});

test("a checkbox keeps the statement being ticked readable", () => {
  const statement = { left: 330, top: 300, width: 500, height: 22 };
  const [badge] = layout({
    viewport: { width: 1280, height: 790 },
    reviewed: [{ left: 304, top: 302, width: 18, height: 18, type: "checkbox", label: statement }],
  });
  assert.equal(covers(badge!, statement), false);
});
