import assert from "node:assert/strict";
import test from "node:test";
import type { Ref } from "vue";

import { mountComposable, settle } from "./support/renderer-mount.js";

// A non-literal specifier keeps this renderer module out of the Node type check.
const sidebarModule = "../src/desktop/renderer/src/app/use-sidebar.js";
type Sidebar = { sidebarOpen: Ref<boolean>; showSidebar(): void; closeNarrowSidebar(): void };

async function sidebar(matches: boolean) {
  const { useSidebar } = await import(sidebarModule) as { useSidebar(): Sidebar };
  let changed: (() => void) | undefined;
  const screen = { matches, addEventListener: (_: string, listener: () => void) => { changed = listener; },
    removeEventListener: () => { changed = undefined; } };
  const names = ["window", "document"] as const;
  const globals = globalThis as unknown as Record<string, unknown>;
  const before = names.map((name) => globals[name]);
  const target = { addEventListener: () => undefined, removeEventListener: () => undefined };
  globals.window = { ...target, matchMedia: () => screen };
  globals.document = { ...target, querySelector: () => null, activeElement: null };
  const { result, unmount } = mountComposable(() => useSidebar());
  return {
    ...result,
    resize: (narrow: boolean) => { screen.matches = narrow; changed?.(); },
    /** The focus moves a moment after the sidebar did, and still needs the page. */
    close: async () => { await settle(); unmount(); names.forEach((name, index) => { globals[name] = before[index]; }); },
  };
}

// A window made narrow for a moment, or moved to a small screen, came back without its sidebar.
test("the sidebar is back once the window is wide again", async () => {
  const app = await sidebar(false);
  try {
    app.resize(true);
    assert.equal(app.sidebarOpen.value, false);
    app.resize(false);
    assert.equal(app.sidebarOpen.value, true);
  } finally { await app.close(); }
});

test("a sidebar the user has closed stays closed, and one that starts narrow opens with the window", async () => {
  const closed = await sidebar(false);
  try {
    closed.sidebarOpen.value = false;
    closed.resize(true);
    closed.resize(false);
    assert.equal(closed.sidebarOpen.value, false);
  } finally { await closed.close(); }
  const small = await sidebar(true);
  try {
    assert.equal(small.sidebarOpen.value, false);
    small.showSidebar();
    small.closeNarrowSidebar();
    assert.equal(small.sidebarOpen.value, false);
    small.resize(false);
    assert.equal(small.sidebarOpen.value, true);
  } finally { await small.close(); }
});
