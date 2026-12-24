import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

/** Rules outside any @media block, by selector. */
async function rules(name: string): Promise<Map<string, string>> {
  const url = new URL(`../src/desktop/renderer/src/${name}`, import.meta.url);
  const css = (await readFile(url, "utf8"))
    .replace(/[\s\S]*<style scoped>|<\/style>[\s\S]*/gu, "")
    .replace(/\/\*[\s\S]*?\*\//gu, "")
    .replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/gu, "");
  return new Map([...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)]
    .map((match) => [match[1]!.trim(), match[2]!.replace(/\s+/gu, " ").trim()]));
}

test("the tracker detail header leaves room for the window's own buttons", async () => {
  // They sit in the same corner on Windows and Linux; the variable is 0px on macOS.
  const header = (await rules("styles/tracker-forms.css")).get(".tracker-detail-header");
  assert.match(header ?? "", /padding: \S+ calc\(\S+ \+ var\(--window-controls-width, 0px\)\) /u);
});

test("a collapsed sidebar can be reopened from every view, at any width", async () => {
  for (const [file, toggle, display] of [
    ["styles/page-header.css", ".page-sidebar-toggle", "inline-flex"],
    ["agent-tasks/AgentTasksView.vue", ".sidebar-button", "grid"],
  ] as const) {
    const all = await rules(file);
    assert.equal(all.get(toggle), "display: none;", `${toggle} is hidden beside an open sidebar`);
    assert.equal(all.get(`.sidebar-hidden ${toggle}`), `display: ${display};`, toggle);
  }
});

test("the tabs and tools of a page wrap instead of running under the window's buttons", async () => {
  const header = (await rules("styles/page-header.css")).get(".page-header") ?? "";
  assert.match(header, /padding: \S+ calc\(\S+ \+ var\(--window-controls-width, 0px\)\) /u);
  assert.match(header, /flex-wrap: wrap;/u);
  assert.match((await rules("styles/page-header.css")).get(".pane-toolbar") ?? "", /flex-wrap: wrap;/u);
  const all = await rules("styles/experience-library-layout.css");
  // A fixed search width would push the tools out of the header again.
  assert.doesNotMatch(all.get(".experience-search") ?? "", /(?:^|; )width:/u);
});

test("a dialog on a narrow or zoomed window keeps to the width beside the window's buttons", async () => {
  // Their backdrop reserves that room; a width taken from the viewport ran into it again.
  for (const [file, dialog] of [
    ["styles/base-privacy-data.css", ".privacy-data-dialog"],
    ["styles/base-settings-dialog.css", ".settings-dialog"],
  ] as const) {
    const css = await readFile(new URL(`../src/desktop/renderer/src/${file}`, import.meta.url), "utf8");
    const widths = [...css.matchAll(new RegExp(`\\${dialog} \\{([^}]*)\\}`, "gu"))]
      .slice(1).map((match) => /(?:^|\s)width: ([^;]+);/u.exec(match[1]!)?.[1]);
    assert.ok(widths.length > 0, dialog);
    for (const width of widths) assert.doesNotMatch(width ?? "", /100vw/u, dialog);
  }
});
