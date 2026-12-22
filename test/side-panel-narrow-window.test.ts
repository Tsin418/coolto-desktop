import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ref } from "vue";

import { mountComposable, settle } from "./support/renderer-mount.js";

const read = (path: string) =>
  readFileSync(new URL(`../src/desktop/renderer/src/${path}`, import.meta.url), "utf8");

// At 200% zoom a normal window is narrower than 820 px. The JD and the match report were
// hidden there: the card opened nothing.
test("a narrow window shows the JD and the match report in place of the chat", () => {
  const css = read("styles/base-resume-picker-dialog.css");
  const narrow = css.slice(css.indexOf("@media (max-width: 820px)"));
  const rules = [...narrow.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].map(([, names, body]) =>
    ({ names: names!.replace(/\/\*[\s\S]*?\*\//gu, "").split(",").map((name) => name.trim()), body: body! }));
  const having = (pattern: RegExp) => rules.filter(({ body }) => pattern.test(body)).flatMap(({ names }) => names);
  for (const panel of [".jd-detail-panel", ".match-report-panel"]) {
    assert.ok(!having(/display: none/u).includes(panel), `${panel} is hidden`);
    assert.ok(having(/display: none/u).includes(`.workspace-body:has(> ${panel}) > .chat-pane`));
    assert.ok(having(/width: 100%/u).includes(panel));
  }
});

test("a request sent from a panel goes back to the chat that answers it", () => {
  const shell = read("app/use-app-shell.ts");
  const send = shell.slice(shell.indexOf("async function send("), shell.indexOf("async function retry("));
  assert.match(send, /if \(narrowScreen\.matches\) artifactOpen\.value = false;[\s\S]+session\.send\(/u);
});

// Non-literal specifiers keep renderer modules out of the Node type check.
const focusModule = "../src/desktop/renderer/src/app/use-side-panel-focus.js";

test("the focus follows a panel that covers the chat, and returns to the card", async () => {
  const { useSidePanelFocus } = await import(focusModule);
  const page = { activeElement: undefined as unknown, body: {} };
  const element = (inChat: boolean) => {
    const self = { isConnected: true, focus: () => { page.activeElement = self; },
      closest: (name: string) => inChat && name === ".chat-pane" ? self : null };
    return self;
  };
  const [card, toggle, row] = [element(true), element(false), element(false)];
  const globals = globalThis as unknown as { document?: unknown };
  const before = globals.document;
  globals.document = Object.assign(page, { querySelector: () => toggle });
  try {
    const open = ref(false);
    let narrow = true;
    const mounted = mountComposable(() => useSidePanelFocus(open, () => narrow));
    const show = async (value: boolean) => { open.value = value; await settle(); };

    page.activeElement = card;
    await show(true);
    assert.equal(page.activeElement, toggle, "the button that closes the panel");
    await show(false);
    assert.equal(page.activeElement, card);

    await show(true);
    page.activeElement = row;
    await show(false);
    assert.equal(page.activeElement, row, "the user went on to something else");

    narrow = false;
    page.activeElement = card;
    await show(true);
    assert.equal(page.activeElement, card, "both fit side by side");
    mounted.unmount();
  } finally { globals.document = before; }
});

test("the preview button never opens nothing: without the report or JD it shows the resume", () => {
  const shell = read("app/use-app-shell.ts");
  const toggle = shell.slice(shell.indexOf("async function toggleArtifact("), shell.indexOf("async function toggleBrowser("));
  assert.match(toggle, /session\.activeJd\.value/u);
  assert.match(toggle, /session\.activeMatchReport\.value/u);
  assert.match(toggle, /activeArtifactType\.value = "resume";[\s\S]+restoreCurrentResumeContext\(\)/u);
});

const sidebarModule = "../src/desktop/renderer/src/app/use-sidebar-focus.js";

// In a narrow window the sidebar lies over the page. Tab went through the page under it first,
// and after choosing a page the focus was on the close button of the window.
test("the focus goes into a sidebar that covers the page, and back to the page", async () => {
  const { useSidebarFocus } = await import(sidebarModule);
  type Listener = (event: object) => void;
  let listeners: { type: string; listener: Listener }[] = [];
  const fire = (type: string, event: object) =>
    listeners.filter((entry) => entry.type === type).forEach(({ listener }) => listener(event));
  const on = {
    addEventListener: (type: string, listener: Listener) => { listeners.push({ type, listener }); },
    removeEventListener: (_type: string, listener: Listener) => {
      listeners = listeners.filter((entry) => entry.listener !== listener);
    },
  };
  const page = { activeElement: undefined as unknown, body: {}, querySelectorAll: () => [], ...on };
  const element = (area: string) => {
    const self = { closest: (names: string) => names.split(", ").includes(area) ? self : null,
      focus: () => { page.activeElement = self; fire("focusin", { target: self }); } };
    return self;
  };
  const [first, item, scrim, control] = [element(".sidebar"), element(".sidebar"), element(".sidebar-scrim"), element("main")];
  let ready = true;
  const main = Object.assign(element("main"), { tabIndex: 0, querySelector: () => ready ? control : null });
  const globals = globalThis as unknown as { document?: unknown; window?: unknown };
  const before = { document: globals.document, window: globals.window };
  globals.document = Object.assign(page, { querySelector: (name: string) => name.startsWith("main") ? main : first });
  globals.window = on;
  try {
    const open = ref(false);
    let narrow = true;
    const mounted = mountComposable(() => useSidebarFocus(open, () => narrow));
    const show = async (value: boolean) => { open.value = value; await settle(); };

    control.focus();
    await show(true);
    assert.equal(page.activeElement, first, "into the sidebar");
    fire("keydown", { key: "Escape", preventDefault() {} });
    await settle();
    assert.equal(open.value, false, "Escape closes it");
    assert.equal(page.activeElement, control, "back to the page");

    await show(true);
    item.focus();
    ready = false;
    await show(false);
    assert.equal(page.activeElement, main, "the chosen page is still loading");
    ready = true;

    await show(true);
    scrim.focus();
    await settle();
    assert.equal(open.value, true);
    control.focus();
    await settle();
    assert.equal(open.value, false, "Tab out of it closes it: nothing under it can be seen");
    assert.equal(page.activeElement, control);

    narrow = false;
    await show(true);
    assert.equal(page.activeElement, control, "both fit side by side");
    control.focus();
    await settle();
    assert.equal(open.value, true);
    mounted.unmount();
    assert.deepEqual(listeners, []);
  } finally { Object.assign(globals, before); }
});

// At 200% zoom the buttons of "Schedule interview" were below the window, and nothing scrolled.
test("every dialog scrolls when the window is lower than the dialog", () => {
  const css = read("styles/base-resume-picker-dialog.css").replace(/\r/gu, "");
  // Zero specificity: a dialog with its own height and scroll area keeps them.
  const rule = css.split(":where(.dialog-card) {")[1]?.split("}")[0] ?? "";
  assert.match(rule, /max-height: calc\(100vh - 48px\);/u);
  assert.match(rule, /overflow-y: auto;/u);
});
