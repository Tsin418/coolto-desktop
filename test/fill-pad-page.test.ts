import assert from "node:assert/strict";
import test, { mock } from "node:test";

import { deferred, mountComposable, settle } from "./support/renderer-mount.js";

const listeners = new Map<string, () => void>();
(globalThis as any).localStorage = { getItem: () => null, setItem: () => undefined };
Object.defineProperty(globalThis, "navigator", { configurable: true, value: { language: "zh-CN" } });
(globalThis as any).document = { documentElement: {}, querySelector: () => null, querySelectorAll: () => [] };
(globalThis as any).window = {
  addEventListener: (name: string, listener: () => void) => listeners.set(name, listener), removeEventListener: () => undefined,
};
const { useFillPad } = await import("../src/desktop/renderer/src/fill-pad/" + "use-fill-pad.js") as any;

function page(jdId = "jd-1") {
  const state = { jdId, secret: "浙江", reads: 0, copyFails: false, gate: undefined as Promise<void> | undefined };
  let changed = (): void => undefined;
  const api = {
    get: async () => {
      state.reads += 1;
      const { jdId: shown } = state;
      await state.gate;
      return { job: { jdId: shown }, sections: [], answers: [], otherSiteAnswers: 0 };
    },
    copy: async () => { if (state.copyFails) throw new Error("这一项已经改过了，请重试"); },
    reveal: async () => state.secret,
    onChanged: (listener: () => void) => { changed = listener; return () => undefined; },
  };
  const mounted = mountComposable(() => useFillPad(api));
  return { pad: mounted.result as any, state, changed: () => changed(), focus: () => listeners.get("focus")!(), unmount: mounted.unmount };
}

test("the eye pressed from another window shows the value, although coming to the front reads everything again", async () => {
  const { pad, state, focus, unmount } = page();
  await settle();
  // The window comes to the front with the press, before the click.
  const slow = deferred<void>();
  state.gate = slow.promise;
  focus();
  await pad.reveal("answer:a2");
  slow.resolve();
  await settle();
  assert.equal(pad.shown.get("answer:a2"), "浙江");
  state.secret = "江苏";
  focus();
  await settle();
  assert.equal(pad.shown.get("answer:a2"), "江苏");
  // The next job starts covered.
  state.jdId = "jd-2";
  focus();
  await settle();
  assert.equal(pad.shown.size, 0);
  unmount();
});

test("a value shown and forgotten is covered again", async () => {
  const { pad, unmount } = page();
  await settle();
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    await pad.reveal("answer:a2");
    mock.timers.tick(30_000);
    assert.equal(pad.shown.size, 1);
    // Covered by hand and shown once more: the time starts over.
    await pad.reveal("answer:a2");
    assert.equal(pad.shown.size, 0);
    await pad.reveal("answer:a2");
    mock.timers.tick(45_000);
    assert.equal(pad.shown.size, 1);
    mock.timers.tick(15_000);
    assert.equal(pad.shown.size, 0);
  } finally { mock.timers.reset(); }
  unmount();
});

test("a copy that did not happen says so until the next click, not for a moment", async () => {
  const { pad, state, focus, unmount } = page();
  await settle();
  state.copyFails = true;
  await pad.copy("job:jd-1:message", "求职信", {});
  await settle();
  focus();
  await settle();
  assert.equal(pad.error.value, "这一项已经改过了，请重试");
  assert.equal(pad.copied.size, 0);
  state.copyFails = false;
  await pad.copy("job:jd-1:message", "求职信", {});
  assert.equal(pad.error.value, "");
  unmount();
});

test("many changes in a row are read once more, not once each", async () => {
  const { state, changed, unmount } = page();
  await settle();
  const before = state.reads;
  const slow = deferred<void>();
  state.gate = slow.promise;
  for (let write = 0; write < 50; write += 1) changed();
  slow.resolve();
  await settle();
  assert.equal(state.reads - before, 2);
  unmount();
});
