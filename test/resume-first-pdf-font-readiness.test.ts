import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import { deferred, settle } from "./support/renderer-mount.js";

// Non-literal: renderer modules use extensionless imports that Node tsc rejects (TS2835).
const fontModule = "../src/desktop/renderer/src/resume-renderer/font-readiness.js";
const compileModule = "../src/desktop/renderer/src/resume-renderer/compile.js";
const templateModule = "../src/desktop/renderer/src/resume-renderer/template.js";

// Measurement calibrates CJK widths with "水" even on an English page, which starts
// the large Chinese font load; with `font-display: block` the PDF printed right after the
// compile result then misses bullets, dates and locations.

interface FakeFonts {
  loads: string[];
  ready: Promise<unknown>;
  load(specification: string): Promise<unknown[]>;
  check(specification: string): boolean;
}

function fakeFonts(loaded: (specification: string) => boolean): FakeFonts {
  const fonts: FakeFonts = {
    loads: [],
    ready: Promise.resolve(),
    load: async (specification) => { fonts.loads.push(specification); return []; },
    check: (specification) => fonts.loads.includes(specification) && loaded(specification),
  };
  return fonts;
}

function withDocument(t: TestContext, document: Record<string, unknown>): void {
  const globals = globalThis as Record<string, unknown>;
  const saved = Object.fromEntries(
    ["document", "window", "requestAnimationFrame", "getComputedStyle", "HTMLElement"]
      .map((key) => [key, globals[key]]),
  );
  t.after(() => Object.assign(globalThis, saved));
  Object.assign(globals, {
    document,
    window: { innerWidth: 900, innerHeight: 1200, devicePixelRatio: 1 },
    requestAnimationFrame: (callback: () => void) => setTimeout(callback, 0),
    getComputedStyle: () => ({ fontSize: "13px", lineHeight: "15.34px" }),
    HTMLElement: FakeElement,
  });
}

class FakeElement {
  className = "";
  readonly dataset: Record<string, string> = {};
  readonly style = { setProperty: () => undefined };
  readonly children: FakeElement[] = [];
  #text = "";
  constructor(private readonly onQuery: () => void = () => undefined) {}
  get textContent(): string { return this.#text + this.children.map((child) => child.textContent).join(""); }
  set textContent(value: string) { this.#text = value; }
  append(...nodes: FakeElement[]): void { this.children.push(...nodes); }
  replaceChildren(): void { this.children.length = 0; }
  querySelector(): null { this.onQuery(); return null; }
}

test("font readiness loads the Chinese font for an English-only page and requires it", async (t) => {
  const { waitForResumeFonts } = await import(fontModule);
  const { requireResumeTemplate } = await import(templateModule);
  const template = requireResumeTemplate("resume-standard");
  const page = new FakeElement();
  page.textContent = "Alex Chen Software Engineer 2024.01 – 2025.06";

  const fonts = fakeFonts(() => true);
  withDocument(t, { fonts });
  const result = await waitForResumeFonts(page, template);
  assert.ok(fonts.loads.some((spec) => spec.includes(`"${template.fonts.chinese.family}"`)), fonts.loads.join());
  assert.equal(result.ready, true);
  // The reported families stay the ones the page text uses.
  assert.deepEqual(result.loadedFamilies, [template.fonts.english.family]);

  const broken = fakeFonts((spec) => !spec.includes(`"${template.fonts.chinese.family}"`));
  withDocument(t, { fonts: broken });
  assert.deepEqual(await waitForResumeFonts(page, template), { ready: false, loadedFamilies: [] });
});

test("compile reports only after font loads started by measurement finish", async (t) => {
  const { compileResume } = await import(compileModule);
  let measured = false;
  const fonts = fakeFonts(() => true);
  const afterMeasurement = deferred<void>();
  Object.defineProperty(fonts, "ready", {
    get: () => measured ? afterMeasurement.promise : Promise.resolve(),
  });
  withDocument(t, {
    fonts,
    createElement: () => new FakeElement(() => { measured = true; }),
  });

  let done = false;
  const compiling = compileResume(new FakeElement(), {
    language: "en-US",
    contact: { name: "Alex Chen", email: null, phone: null, location: null },
    sections: [],
  }).then((result: unknown) => { done = true; return result; });
  for (let tick = 0; tick < 20 && !measured; tick += 1) await settle();
  for (let tick = 0; tick < 5; tick += 1) await settle();
  assert.equal(measured, true, "measurement ran");
  assert.equal(done, false, "compile result must wait for the measurement's font loads");

  afterMeasurement.resolve();
  const result = await compiling as { fontsReady: boolean };
  assert.equal(result.fontsReady, true);
});
