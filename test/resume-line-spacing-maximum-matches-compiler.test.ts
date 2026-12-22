import assert from "node:assert/strict";
import test from "node:test";
import { ref } from "vue";

// Non-literal: renderer modules use extensionless imports that Node tsc rejects (TS2835).
const previewModule = "../src/desktop/renderer/src/resume-workspace/use-resume-line-spacing-preview.js";
const AVAILABLE_PX = 1000;
const MAXIMUM_USAGE = 0.98;
const TEMPLATE_LINE_HEIGHT = 1.18;

/** 50 lines of 13px text, plus what the compiler's fixed scale adds over this monitor's. */
const visibleHeight = (lineHeight: number) => 50 * 13 * lineHeight;
const compiledUsage = (lineHeight: number, gapPx: number) =>
  Number(((visibleHeight(lineHeight) + gapPx) / AVAILABLE_PX).toFixed(4));

class FakeElement {
  readonly children: FakeElement[] = [];
  readonly textContent = "text";
  readonly clientHeight = AVAILABLE_PX;
  readonly scrollHeight = AVAILABLE_PX;
  readonly style = { setProperty: (_name: string, value: string) => { lineHeight = Number(value); } };
  constructor(readonly bottom: () => number, readonly query: Record<string, FakeElement> = {}) {}
  querySelector(selector: string) { return this.query[selector] ?? null; }
  getBoundingClientRect() { return { top: 0, bottom: this.bottom(), width: 794 }; }
}
let lineHeight = TEMPLATE_LINE_HEIGHT;

async function maximumFor(gapPx: number, draftLineHeight = TEMPLATE_LINE_HEIGHT): Promise<number> {
  const { useResumeLineSpacingPreview } = await import(previewModule);
  const content = new FakeElement(() => visibleHeight(lineHeight));
  content.children.push(new FakeElement(() => visibleHeight(lineHeight)));
  const page = new FakeElement(() => 0, {
    ".resume-document-content-box": new FakeElement(() => AVAILABLE_PX),
    ".resume-document-content": content,
  });
  const frame = new FakeElement(() => 0, { ".resume-document-page": page });
  // renderResume draws the draft at its own line height before the maximum is refreshed.
  lineHeight = draftLineHeight;
  let maximum = Number.NaN;
  const preview = useResumeLineSpacingPreview({
    root: ref(new FakeElement(() => 0, { ".resume-document-frame": frame })),
    draft: () => ({ compileResult: {
      usageRatio: compiledUsage(draftLineHeight, gapPx),
      effectiveTargetBand: { maximum: MAXIMUM_USAGE },
    } }),
    percent: () => 100,
    onMaximum: (value: number) => { maximum = value; },
  });
  preview.setTemplate({ styles: { body: { line_height: TEMPLATE_LINE_HEIGHT } } });
  preview.refreshMaximum();
  return maximum;
}

test("the largest line spacing offered on a scaled display is one the compiler accepts", async (t) => {
  const globals = globalThis as Record<string, unknown>;
  const saved = { HTMLElement: globals.HTMLElement, getComputedStyle: globals.getComputedStyle };
  t.after(() => Object.assign(globalThis, saved));
  globals.HTMLElement = FakeElement;
  globals.getComputedStyle = () => ({ width: "794px", fontSize: "13px", lineHeight: "15px" });

  const accepted = (percent: number, gapPx: number) =>
    compiledUsage(TEMPLATE_LINE_HEIGHT * percent / 100, gapPx) <= MAXIMUM_USAGE;
  assert.equal(await maximumFor(0), 127);
  for (const gapPx of [4, 7.9]) {
    for (const drawnAt of [TEMPLATE_LINE_HEIGHT, 1.2]) {
      const maximum = await maximumFor(gapPx, drawnAt);
      assert.ok(accepted(maximum, gapPx), `${maximum}% with a ${gapPx}px gap would be refused`);
      assert.ok(!accepted(maximum + 2, gapPx), `${maximum}% with a ${gapPx}px gap is too cautious`);
    }
  }
});
