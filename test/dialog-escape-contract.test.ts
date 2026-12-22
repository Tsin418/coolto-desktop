import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import test from "node:test";

const RENDERER = join(process.cwd(), "src/desktop/renderer/src");

function components(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? components(path) : path.endsWith(".vue") ? [path] : [];
  });
}

/** Must be answered with a button: the terms of use, before anything else can be used. */
const MUST_ANSWER = new Set(["PrivacyConsentDialog.vue"]);
const HANDLES = /useEscapeLayer|useLoopDialogFocus|Escape|keydown\.esc/u;

test("every dialog closes with Escape", () => {
  const all = components(RENDERER).map((path) => ({ name: basename(path), text: readFileSync(path, "utf8") }));
  const tracker = readFileSync(join(RENDERER, "tracker/use-tracker-dialog-escape.ts"), "utf8");
  const missing = all.filter(({ name, text }) => {
    if (!/aria-modal="true"/u.test(text) || MUST_ANSWER.has(name) || HANDLES.test(text)) return false;
    // The tracker page closes the dialogs it opens itself.
    const tag = `<${name.replace(".vue", "")}`;
    return !all.some((parent) => parent.text.includes(tag) &&
      /useTrackerDialogEscape|Tracker|Application/u.test(parent.name) && tracker.includes("useEscapeLayer"));
  });
  assert.deepEqual(missing.map(({ name }) => name), []);
});

test("menus of the sidebar close with Escape and say whether they are open", () => {
  const sidebar = readFileSync(join(RENDERER, "components/Sidebar.vue"), "utf8");
  assert.match(sidebar, /useEscapeLayer\(\(\) => Boolean\(openMenuId\.value\)/u);
  assert.match(sidebar, /:aria-expanded="openMenuId === conversation\.id"/u);
});

test("a button without text has a name and a tooltip", () => {
  const icon = /^(?:\s|<[A-Z]\w*[^>]*\/>|<component[^>]*\/>|<span[^>]*aria-hidden="true"[^>]*\/>)*$/u;
  const missing = components(RENDERER).flatMap((path) => {
    const template = readFileSync(path, "utf8").split("<template>").slice(1).join("<template>");
    return [...template.matchAll(/<button\b((?:"[^"]*"|[^>"])*)>([\s\S]*?)<\/button>/gu)]
      .filter(([, attributes, content]) => icon.test(content!) &&
        !(/aria-label/u.test(attributes!) && /\btitle=/u.test(attributes!)) &&
        // The dimmed page behind the sidebar is one large button; a tooltip would follow the mouse.
        !/sidebar-scrim/u.test(attributes!))
      .map(([, attributes]) => `${basename(path)}: ${attributes!.replace(/\s+/gu, " ").trim().slice(0, 100)}`);
  });
  assert.deepEqual(missing, []);
});
