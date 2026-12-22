import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";

import { setLocale, translate } from "../src/desktop/renderer/src/i18n/locale.js";

const styles = new URL("../src/desktop/renderer/src/styles/", import.meta.url);

async function css(name: string): Promise<string> {
  return (await readFile(new URL(name, styles), "utf8")).replace(/\/\*[\s\S]*?\*\//gu, "");
}

function rule(source: string, selector: string): string {
  const found = [...source.matchAll(/([^{}]+)\{([^{}]*)\}/gu)]
    .find((match) => match[1]!.trim() === selector);
  return (found?.[2] ?? "").replace(/\s+/gu, " ").trim();
}

test("the actions in the application details wrap, so none is out of sight", async () => {
  // They sat in one row that scrolled sideways without a visible scrollbar.
  const row = rule(await css("tracker-forms.css"), ".tracker-asset-links");
  assert.match(row, /flex-wrap: wrap;/u);
  assert.doesNotMatch(row, /overflow/u);
});

test("an experience's start and end dates stay inside their own columns", async () => {
  // Fixed minimum widths made each pair wider than its column and overlap the next one.
  const source = await css("experience-library-editor.css");
  assert.match(rule(source, ".experience-date-control"), /flex-wrap: wrap;/u);
  for (const part of [".dialog-select", "input"]) {
    assert.match(rule(source, `.experience-date-control > ${part}`), /min-width: 0;/u, part);
  }
});

test("a label that a style writes in Chinese has the catalog's English for the English app", async () => {
  setLocale("en-US");
  try {
    let checked = 0;
    for (const file of (await readdir(styles)).filter((name) => name.endsWith(".css"))) {
      const source = await css(file);
      for (const [, selector, body] of source.matchAll(/([^{}]+)\{([^{}]*)\}/gu)) {
        const label = /content: "([^"]*\p{Script=Han}[^"]*)"/u.exec(body!)?.[1];
        if (!label) continue;
        const english = rule(source, `:lang(en) ${selector!.trim()}`);
        assert.equal(english, `content: "${translate(label)}";`, `${file}: ${label}`);
        assert.notEqual(translate(label), label, label);
        checked += 1;
      }
    }
    assert.ok(checked > 0);
  } finally {
    setLocale("zh-CN");
  }
});

test("the question before quitting lies above every other layer", async () => {
  const { readdir, readFile: read } = await import("node:fs/promises");
  const folder = new URL("../src/desktop/renderer/src/styles/", import.meta.url);
  let top = 0;
  const others: number[] = [];
  for (const name of await readdir(folder)) {
    if (!name.endsWith(".css")) continue;
    for (const rule of (await read(new URL(name, folder), "utf8")).matchAll(/([^{}]+)\{[^{}]*z-index:\s*(\d+)/gu)) {
      if (rule[1]!.includes("dialog-backdrop--topmost")) top = Number(rule[2]);
      else others.push(Number(rule[2]));
    }
  }
  assert.ok(top > Math.max(...others), `${top} is not above ${Math.max(...others)}`);
  const dialog = await read(new URL("../components/OpenFormsDialog.vue", folder), "utf8");
  assert.match(dialog, /class="dialog-backdrop dialog-backdrop--topmost"/u);
});
