import assert from "node:assert/strict";
import { EventEmitter, getEventListeners } from "node:events";
import test from "node:test";

import { executeInSameOriginFrames } from "../src/desktop/main/browser/browser-frame-execution.js";

// A guarded page script attaches tab-lifecycle listeners, an abort listener and a timer
// while it runs; all of them must be gone once it settles, or every poll leaks one.
class ControlledContents extends EventEmitter {
  settle: Array<(value: unknown) => void> = [];
  fail: Array<(error: Error) => void> = [];
  executeJavaScript(): Promise<unknown> {
    return new Promise((resolve, reject) => { this.settle.push(resolve); this.fail.push(reject); });
  }
  isDestroyed() { return false; }
  isCrashed() { return false; }
}

function guards(contents: EventEmitter, signal: AbortSignal) {
  return [
    contents.listenerCount("destroyed"),
    contents.listenerCount("render-process-gone"),
    getEventListeners(signal, "abort").length,
  ];
}

const timers = () => process.getActiveResourcesInfo().filter((kind) => kind === "Timeout").length;

test("a resolved page script leaves no listeners or timers behind", { timeout: 3000 }, async () => {
  const contents = new ControlledContents();
  const ac = new AbortController();
  const baseline = timers();
  const pending = executeInSameOriginFrames<number>(contents as never, "1", { signal: ac.signal });
  await Promise.resolve();
  assert.deepEqual(guards(contents, ac.signal), [1, 1, 1], "the call is guarded while in flight");
  assert.equal(timers(), baseline + 1, "the call has a time cap while in flight");
  contents.settle[0]!(7);
  assert.deepEqual((await pending).map((item) => item.value), [7]);
  assert.deepEqual(guards(contents, ac.signal), [0, 0, 0]);
  assert.equal(timers(), baseline);
});

test("a rejected or interrupted page script also cleans up", { timeout: 3000 }, async () => {
  const contents = new ControlledContents();
  const ac = new AbortController();
  const baseline = timers();
  const failing = executeInSameOriginFrames(contents as never, "1", { signal: ac.signal });
  await Promise.resolve();
  contents.fail[0]!(new Error("page threw"));
  await assert.rejects(failing, /page threw/u);
  assert.deepEqual(guards(contents, ac.signal), [0, 0, 0]);
  const aborted = executeInSameOriginFrames(contents as never, "1", { signal: ac.signal });
  await Promise.resolve();
  ac.abort();
  await assert.rejects(aborted, /已取消/u);
  assert.deepEqual(guards(contents, ac.signal), [0, 0, 0]);
  assert.equal(timers(), baseline);
});
