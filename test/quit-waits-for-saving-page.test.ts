import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";

import { pageBlocksUnload } from "../src/desktop/main/page-unsaved-check.js";

const helper = "../src/desktop/renderer/src/app/save-before-leaving.js";
const { saveBeforeLeaving } = await import(helper) as { saveBeforeLeaving(save: () => Promise<unknown>): () => void };

/** What the app learns from a page with these listeners. */
async function asked(listen: (window: EventTarget) => void): Promise<boolean> {
  const window = new EventTarget();
  (globalThis as { window?: unknown }).window = window;
  listen(window);
  return pageBlocksUnload({
    isDestroyed: () => false,
    webContents: { executeJavaScript: (code: string) => runInNewContext(code, { window, Event, Promise, Object, setTimeout }) as Promise<unknown> },
  } as never);
}

test("quitting waits until the last words of the page are saved", async () => {
  let saved = false;
  assert.equal(await asked(() => {
    saveBeforeLeaving(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); saved = true; });
  }), false);
  assert.equal(saved, true);
});

test("words that cannot be saved at the last moment hold the quit back", async () => {
  let lost = false;
  assert.equal(await asked((window) => {
    window.addEventListener("beforeunload", (event) => { if (lost) event.preventDefault(); });
    saveBeforeLeaving(async () => { lost = true; });
  }), true);
});

test("words that could not be saved before, and can now, no longer hold the quit back", async () => {
  let lost = true;
  assert.equal(await asked((window) => {
    window.addEventListener("beforeunload", (event) => { if (lost) event.preventDefault(); });
    saveBeforeLeaving(async () => { await Promise.resolve(); lost = false; });
  }), false);
});

test("words that are still being saved when the time is up are asked about", async () => {
  assert.equal(await asked((window) => {
    window.addEventListener("beforeunload", (event) => event.preventDefault());
    saveBeforeLeaving(() => new Promise(() => undefined));
  }), true);
});

test("a page with nothing unsaved lets go at once, one with an open form does not", async () => {
  assert.equal(await asked(() => undefined), false);
  assert.equal(await asked((window) => { window.addEventListener("beforeunload", (event) => event.preventDefault()); }), true);
});
