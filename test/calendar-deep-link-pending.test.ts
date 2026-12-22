import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { register } from "node:module";
import test from "node:test";

import type { BrowserWindow } from "electron";

const app = Object.assign(new EventEmitter(), { isPackaged: false });
(globalThis as Record<string, unknown>).__cooltoDeepLinkStub = { app };
const stubUrl = `data:text/javascript,${encodeURIComponent("export const app = globalThis.__cooltoDeepLinkStub.app;")}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);
const { CalendarDeepLinkRouter } = await import("../src/desktop/main/calendar/calendar-deep-link-router.js");

const LINK = "coolto://tracker/application/app-1?interview=interview-2";
const TARGET = { applicationId: "app-1", interviewId: "interview-2" };

function fakeWindow() {
  const state = { loading: true, minimized: false, sent: [] as unknown[] };
  const window = {
    webContents: Object.assign(new EventEmitter(), {
      isLoadingMainFrame: () => state.loading,
      send: (channel: string, target: unknown) => { state.sent.push([channel, target]); },
    }),
    isDestroyed: () => false, isMinimized: () => state.minimized,
    restore: () => undefined, show: () => undefined, focus: () => undefined,
  };
  const finishLoading = () => { state.loading = false; window.webContents.emit("did-stop-loading"); };
  return { window: window as unknown as BrowserWindow, state, finishLoading };
}

test("an event link clicked while the page is loading opens once it has loaded", () => {
  const { window, state, finishLoading } = fakeWindow();
  const router = new CalendarDeepLinkRouter(() => window);
  router.attach(window);
  router.flush(); // ready-to-show, before any link
  router.acceptArguments(["Coolto.exe", LINK]); // e.g. while the page reloads after a crash
  assert.deepEqual(state.sent, []);
  finishLoading();
  assert.deepEqual(state.sent, [["calendar:open-interview", TARGET]]);
  finishLoading();
  assert.equal(state.sent.length, 1, "and only once");
});

test("an event link clicked while the page is ready opens at once", () => {
  const { window, state } = fakeWindow();
  state.loading = false;
  const router = new CalendarDeepLinkRouter(() => window);
  router.attach(window);
  router.acceptArguments([LINK]);
  assert.deepEqual(state.sent, [["calendar:open-interview", TARGET]]);
});
