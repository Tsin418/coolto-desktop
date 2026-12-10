import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { register } from "node:module";
import test, { after, before, mock } from "node:test";

import type { UserServicesResolver } from "../src/desktop/main/user-services.js";

// macOS keeps running with no window; `activate` builds a new window with a new
// services resolver and registers it again. before-quit must flush that one.
class FakeApp extends EventEmitter {
  public quits = 0;
  public quit(): void {
    let prevented = false;
    this.emit("before-quit", { preventDefault: () => { prevented = true; } });
    if (!prevented) this.quits += 1;
  }
}
const fakeApp = new FakeApp();
(globalThis as Record<string, unknown>).__cooltoQuitFlushStub = { app: fakeApp };
const stubUrl = `data:text/javascript,${encodeURIComponent("export const app = globalThis.__cooltoQuitFlushStub.app;")}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { registerQuitFlush, resetQuitFlush } = await import("../src/desktop/main/quit-flush.js");

function resolver(counter: { flushes: number }): UserServicesResolver {
  return { flushPending: async () => { counter.flushes += 1; } } as unknown as UserServicesResolver;
}

async function settle(): Promise<void> {
  for (let index = 0; index < 20; index += 1) await new Promise<void>((resolve) => setImmediate(resolve));
}

before(() => mock.timers.enable({ apis: ["setTimeout"] }));
after(() => mock.timers.reset());

test("before-quit flushes the resolver of the window that exists now", async () => {
  const first = { flushes: 0 };
  const second = { flushes: 0 };
  registerQuitFlush(resolver(first));
  registerQuitFlush(resolver(second)); // window recreated on activate
  fakeApp.quit();
  await settle();
  assert.equal(second.flushes, 1, "the live window's work is flushed before exit");
  assert.equal(first.flushes, 0, "the closed window's cleared resolver is not used");
  assert.equal(fakeApp.quits, 1, "the quit still goes through after the flush");
  assert.equal(fakeApp.listenerCount("before-quit"), 1, "registering again adds no listener");
});

test("a cancelled quit flushes the current resolver on the next attempt", async () => {
  const third = { flushes: 0 };
  resetQuitFlush();
  registerQuitFlush(resolver(third));
  fakeApp.quit();
  await settle();
  assert.equal(third.flushes, 1);
});
