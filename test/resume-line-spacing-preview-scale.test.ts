import assert from "node:assert/strict";
import test from "node:test";
import { ref } from "vue";

// Non-literal: renderer modules use extensionless imports that Node tsc rejects (TS2835).
const previewModule = "../src/desktop/renderer/src/resume-workspace/use-resume-line-spacing-preview.js";

const LAYOUT_WIDTH_PX = 793.7;
const AVAILABLE_HEIGHT_PX = 1000;
const BODY_LINES = 50;
const BODY_FONT_PX = 13;

class FakeElement {
  readonly children: FakeElement[] = [];
  readonly properties = new Map<string, string>();
  readonly style = {
    setProperty: (name: string, value: string) => { this.properties.set(name, value); },
  };
  constructor(
    readonly name: string,
    private readonly rect: () => { top: number; bottom: number; width: number },
    readonly query: Record<string, FakeElement> = {},
  ) {}
  get textContent(): string { return "text"; }
  get clientHeight(): number { return AVAILABLE_HEIGHT_PX; }
  get scrollHeight(): number { return Math.max(AVAILABLE_HEIGHT_PX, layoutUsedHeight()); }
  querySelector(selector: string): FakeElement | null { return this.query[selector] ?? null; }
  getBoundingClientRect() { return this.rect(); }
}

let scale = 1;
let lineHeight = 1.18;
/** What Chromium lays out: body lines grow with the line-height variable, never with zoom. */
const layoutUsedHeight = () => BODY_LINES * BODY_FONT_PX * lineHeight;
// The editor's `transform: scale(s)` shrinks every client rect and offsets the page.
const viewportTop = (layoutTop: number) => 37 + layoutTop * scale;

function fakeEditor(): FakeElement {
  const item = new FakeElement("item", () => ({
    top: viewportTop(0), bottom: viewportTop(layoutUsedHeight()), width: 0,
  }));
  const content = new FakeElement("content", () => ({
    top: viewportTop(0), bottom: viewportTop(layoutUsedHeight()), width: 0,
  }));
  content.children.push(item);
  const box = new FakeElement("box", () => ({
    top: viewportTop(0), bottom: viewportTop(AVAILABLE_HEIGHT_PX), width: 0,
  }));
  const page = new FakeElement("page", () => ({ top: 0, bottom: 0, width: 0 }), {
    ".resume-document-content-box": box,
    ".resume-document-content": content,
  });
  const frame = new FakeElement("frame", () => ({
    top: 0, bottom: 0, width: LAYOUT_WIDTH_PX * scale,
  }), { ".resume-document-page": page });
  const root = new FakeElement("root", () => ({ top: 0, bottom: 0, width: 0 }), {
    ".resume-document-frame": frame,
  });
  const originalSet = frame.style.setProperty;
  frame.style.setProperty = (name, value) => {
    originalSet(name, value);
    if (name === "--resume-body-line-height") lineHeight = Number(value);
  };
  return root;
}

async function maximumAtScale(value: number): Promise<number> {
  const { useResumeLineSpacingPreview } = await import(previewModule);
  scale = value;
  let maximum = Number.NaN;
  const preview = useResumeLineSpacingPreview({
    root: ref(fakeEditor()),
    draft: () => ({ compileResult: { effectiveTargetBand: { maximum: 0.98 } } }),
    percent: () => 100,
    onMaximum: (result: number) => { maximum = result; },
  });
  preview.setTemplate({ styles: { body: { line_height: 1.18 } } });
  preview.refreshMaximum();
  return maximum;
}

test("the safe line spacing maximum does not depend on the editor's zoom", async (t) => {
  const globals = globalThis as Record<string, unknown>;
  const saved = { HTMLElement: globals.HTMLElement, getComputedStyle: globals.getComputedStyle };
  t.after(() => Object.assign(globalThis, saved));
  globals.HTMLElement = FakeElement;
  globals.getComputedStyle = (element: FakeElement) => ({
    width: element.name === "frame" ? `${LAYOUT_WIDTH_PX}px` : "auto",
    fontSize: `${BODY_FONT_PX}px`,
    lineHeight: `${BODY_FONT_PX * lineHeight}px`,
  });

  const unscaled = await maximumAtScale(1);
  // 50 lines * 13px * 1.18 * p% stays within 98% of 1000px up to p = 127.
  assert.equal(unscaled, 127);
  assert.equal(await maximumAtScale(0.75), unscaled);
  assert.equal(await maximumAtScale(0.6), unscaled);
});
