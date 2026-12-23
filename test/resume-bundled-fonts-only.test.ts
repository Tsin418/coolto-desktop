import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const css = (await Promise.all(["fonts.css", "style.css"].map((file) =>
  readFile(new URL(`../src/desktop/renderer/src/resume-renderer/${file}`, import.meta.url), "utf8")))).join("\n");
const renderer = "../src/desktop/renderer/src/resume-renderer/";

const faces = [...css.matchAll(/@font-face \{([^}]+)\}/gu)].map(([, body]) => ({
  family: /font-family: "([^"]+)"/u.exec(body!)![1]!,
  file: /fonts\/([^"]+)"/u.exec(body!)![1]!,
  ranges: /unicode-range: ([^;]+);/u.exec(body!)![1]!.split(",").map((range) => {
    const [from, to] = range.trim().slice(2).split("-").map((code) => Number.parseInt(code, 16));
    return [from!, to ?? from!] as const;
  }),
}));

/** The file that draws a character, or undefined when the computer's own fonts would. */
function drawnWith(selector: string, character: string): string | undefined {
  const rule = css.slice(css.indexOf(`\n${selector} {`));
  const stack = /font-family: ([^;]+);/u.exec(rule)![1]!.split(",").map((name) => name.trim().replaceAll('"', ""));
  const code = character.codePointAt(0)!;
  for (const family of stack) {
    const face = faces.find((item) => item.family === family &&
      item.ranges.some(([from, to]) => code >= from && code <= to));
    if (face) return face.file;
  }
  return undefined;
}

// "–", "•" and quotes were in no range, so every computer drew them with its own serif font.
test("punctuation, arrows and signs in a resume never use a font of the computer", () => {
  for (const selector of [".resume-document-page", '.resume-document-page[data-language^="en"]']) {
    for (const character of "aé–—•·…“”‘’→≥±％℃№Ⅰ①●★αЖ中，（") {
      assert.ok(drawnWith(selector, character), `${selector} ${character}`);
    }
  }
});

test("quotes are Chinese in a Chinese resume and Latin in an English one", () => {
  for (const character of "“”‘’—…") {
    assert.match(drawnWith(".resume-document-page", character)!, /NotoSerifSC/u);
    assert.match(drawnWith('.resume-document-page[data-language^="en"]', character)!, /LiberationSerif/u);
  }
});

test("the page carries its language and the PDF is named after the person", async () => {
  const { renderResume } = await import(`${renderer}render-dom.js`);
  const { requireResumeTemplate } = await import(`${renderer}template.js`);
  const { resumeDocumentTitle } = await import(`${renderer}document-title.js`);
  const globals = globalThis as Record<string, unknown>;
  const saved = globals.document;
  class Node {
    className = ""; lang = ""; dataset: Record<string, string> = {}; style = { setProperty: () => undefined };
    children: Node[] = []; textContent = "";
    append(...nodes: Node[]): void { this.children.push(...nodes); }
    replaceChildren(): void { this.children = []; }
  }
  globals.document = { createElement: () => new Node() };
  try {
    const structure = { language: "en-US", contact: { name: "Alex Chen", email: null, phone: null, location: null }, sections: [] };
    const root = new Node();
    renderResume(root, structure, requireResumeTemplate("resume-standard"));
    assert.equal(root.children[0]!.children[0]!.dataset.language, "en-US");
    assert.equal(root.children[0]!.children[0]!.lang, "en-US");
    assert.equal(resumeDocumentTitle(structure), "Alex Chen - Resume");
    assert.equal(resumeDocumentTitle({ ...structure, language: "zh-CN", contact: { ...structure.contact, name: "陈晓岚" } }), "陈晓岚 - 简历");
    assert.equal(resumeDocumentTitle({ ...structure, language: "zh-CN", contact: null }), "简历");
  } finally {
    globals.document = saved;
  }
});
