import assert from "node:assert/strict";
import test from "node:test";

import type { IpcMain, IpcMainInvokeEvent, WebContents } from "electron";

import "./support/browser-electron-stub.js";
import { BROWSER_IPC_CHANNELS, BROWSER_JOBS_CHANNELS } from "../src/desktop/main/browser/browser-ipc-channels.js";
import { registerBrowserJobsIpc } from "../src/desktop/main/browser/browser-jobs-ipc.js";
import { noteUserInput } from "../src/desktop/main/browser/browser-user-input.js";
import { registerBrowserMainIpc } from "../src/desktop/main/browser/browser-main-ipc.js";
import type { BrowserWindowManager } from "../src/desktop/main/browser/browser-window-manager.js";

type Handler = (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown;

class FakeIpcMain {
  readonly handlers = new Map<string, Handler>();
  public handle(channel: string, handler: Handler): void {
    this.handlers.set(channel, handler);
  }
  public invoke(channel: string, sender: object, ...args: unknown[]): Promise<unknown> {
    const handler = this.handlers.get(channel);
    if (!handler) throw new Error(`missing handler: ${channel}`);
    return Promise.resolve().then(() => handler({ sender } as IpcMainInvokeEvent, ...args));
  }
}

test("main browser IPC validates sender and runtime payloads", async () => {
  const ipc = new FakeIpcMain();
  const mainSender = {} as WebContents;
  const calls: unknown[] = [];
  const manager = {
    open: (input: unknown) => { calls.push(["open", input]); return "opened"; },
  } as unknown as BrowserWindowManager;
  registerBrowserMainIpc(ipc as unknown as IpcMain, mainSender, manager);
  const C = BROWSER_IPC_CHANNELS;

  await assert.rejects(() => ipc.invoke(C.open, {}, undefined), /Unauthorized/u);
  await assert.rejects(() => ipc.invoke(C.open, mainSender, { theme: "blue" }),
    /theme/u);
  await assert.rejects(() => ipc.invoke(C.open, mainSender, { extra: true }),
    /Unknown/u);
  await assert.rejects(() => ipc.invoke(C.open, mainSender, {
    url: "data:text/html,unsafe",
  }), /open URL/u);
  assert.deepEqual(calls, []);

  assert.equal(await ipc.invoke(C.open, mainSender, {
    locale: "zh-CN", theme: "dark", url: "https://example.com/path",
  }), "opened");
  await ipc.invoke(C.open, mainSender, { url: "http://127.0.0.1:8080/" });
  assert.deepEqual(calls, [
    ["open", {
      locale: "zh-CN", theme: "dark", url: "https://example.com/path",
    }],
    ["open", { url: "http://127.0.0.1:8080/" }],
  ]);
});

test("the panel's request counts as a click only when the user pressed something in that window just now", async () => {
  const ipc = new FakeIpcMain();
  let press = (_event: object, _input: { type: string }): void => undefined;
  const mainSender = { on: (name: string, heard: typeof press) => { if (name === "input-event") press = heard; } } as unknown as WebContents;
  const calls: unknown[] = [];
  const manager = { forms: {
    showFormTab: (job: unknown, clicked: boolean) => { calls.push(clicked); return "none"; },
    fillForJob: (jdId: string) => { calls.push(jdId); return "no_form"; },
    stopWaiting: (jdId: string) => { calls.push(`stop ${jdId}`); },
  } } as unknown as BrowserWindowManager;
  registerBrowserMainIpc(ipc as unknown as IpcMain, mainSender, manager);
  const C = BROWSER_IPC_CHANNELS;
  const job = { jdId: "jd-1", url: "https://hr.example/jobs/88" };
  await ipc.invoke(C.showFormTab, mainSender, job);
  press({}, { type: "mouseMove" });
  await ipc.invoke(C.showFormTab, mainSender, job);
  press({}, { type: "mouseDown" });
  await ipc.invoke(C.showFormTab, mainSender, job);
  assert.deepEqual(calls.splice(0), [false, false, true]);

  await assert.rejects(() => ipc.invoke(C.fillOpenForm, mainSender, undefined), /Invalid job/u);
  await assert.rejects(() => ipc.invoke(C.stopFormWait, mainSender, { id: 1 }), /Invalid job/u);
  await assert.rejects(() => ipc.invoke(C.stopFormWait, {}, "jd-1"), /Unauthorized/u);
  await ipc.invoke(C.stopFormWait, mainSender, "jd-1");
  assert.deepEqual(calls, ["stop jd-1"]);
});

test("the button of the browser window gives a permission only at a press in that window", () => {
  const listeners = new Map<string, (event: object, input?: unknown) => void>();
  let press = (_event: object, _input: { type: string }): void => undefined;
  const shell = { on: (_name: string, heard: typeof press) => { press = heard; } } as unknown as WebContents;
  const calls: string[] = [];
  noteUserInput(shell);
  registerBrowserJobsIpc({ removeHandler() {}, handle() {}, removeAllListeners() {},
    on: (channel: string, run: (event: object, input?: unknown) => void) => { listeners.set(channel, run); } } as unknown as IpcMain,
  { shellWebContents: () => shell, abortFill: () => { calls.push("stop"); },
    forms: { fill: (clicked: boolean) => { calls.push(`fill ${clicked}`); } } } as never, async () => ({}) as never);
  const send = (channel: string, sender: object) => listeners.get(channel)!({ sender });
  send(BROWSER_JOBS_CHANNELS.fillForm, {});
  send(BROWSER_JOBS_CHANNELS.fillForm, shell);
  press({}, { type: "rawKeyDown" });
  send(BROWSER_JOBS_CHANNELS.fillForm, shell);
  send(BROWSER_JOBS_CHANNELS.stopFill, {});
  send(BROWSER_JOBS_CHANNELS.stopFill, shell);
  assert.deepEqual(calls, ["fill false", "fill true", "stop"]);
});
