import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { register } from "node:module";
import test, { after, before, mock } from "node:test";

import type { UserServicesResolver } from "../src/desktop/main/user-services.js";

class FakeApp extends EventEmitter {
  public exited = false;
  public quit(): void {
    let prevented = false;
    this.emit("before-quit", { preventDefault: () => { prevented = true; } });
    if (!prevented) this.exited = true;
  }
}
const fakeApp = new FakeApp();
(globalThis as Record<string, unknown>).__cooltoRepeatedQuitStub = { app: fakeApp };
const stubUrl = `data:text/javascript,${encodeURIComponent("export const app = globalThis.__cooltoRepeatedQuitStub.app;")}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);
const { registerQuitFlush, resetQuitFlush } = await import("../src/desktop/main/quit-flush.js");

const flushes: Array<() => void> = [];
registerQuitFlush({
  flushPending: () => new Promise<void>((resolve) => { flushes.push(resolve); }),
} as unknown as UserServicesResolver);

async function settle(): Promise<void> {
  for (let index = 0; index < 20; index += 1) await new Promise<void>((resolve) => setImmediate(resolve));
}

before(() => mock.timers.enable({ apis: ["setTimeout"] }));
after(() => mock.timers.reset());

test("quitting again while the transcript is being saved still waits for the save", async () => {
  fakeApp.quit(); // Cmd+Q
  fakeApp.quit(); // Cmd+Q pressed twice, or tray 退出 after it
  await settle();
  assert.equal(fakeApp.exited, false);
  assert.equal(flushes.length, 1, "one save per quit");
  flushes[0]!();
  await settle();
  assert.equal(fakeApp.exited, true);
});

test("a quit cancelled while the transcript is being saved does not come back", async () => {
  fakeApp.exited = false;
  flushes.length = 0;
  resetQuitFlush();
  fakeApp.quit();
  resetQuitFlush(); // 取消 in the draft prompt of a window closed meanwhile
  flushes[0]!();
  await settle();
  assert.equal(fakeApp.exited, false);
  fakeApp.quit();
  flushes[1]!();
  await settle();
  assert.equal(fakeApp.exited, true, "a later quit saves again and goes through");
});

test("a save that hangs delays a repeated quit by two seconds at most", async () => {
  fakeApp.exited = false;
  resetQuitFlush();
  fakeApp.quit();
  fakeApp.quit();
  await settle();
  assert.equal(fakeApp.exited, false);
  mock.timers.tick(2_000);
  await settle();
  assert.equal(fakeApp.exited, true);
});
