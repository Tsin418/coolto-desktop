import type { IpcMain, IpcMainInvokeEvent, WebContents } from "electron";

import {
  normalizeBrowserNavigationUrl,
} from "../../../browser/browser-navigation-url.js";
import type {
  BrowserLocale,
  BrowserOpenInput,
} from "../../shared/types.js";
import { BROWSER_IPC_CHANNELS } from "./browser-ipc-channels.js";
import { noteUserInput, userPressed } from "./browser-user-input.js";
import type { BrowserWindowManager } from "./browser-window-manager.js";

/** The apply panel saves what was typed before it asks for the form. */
const CLICK_MS = 10_000;

export function registerBrowserMainIpc(
  ipcMain: IpcMain,
  mainContents: WebContents,
  manager: BrowserWindowManager,
): void {
  const C = BROWSER_IPC_CHANNELS;
  noteUserInput(mainContents);
  ipcMain.handle(C.open, (event, input: unknown) => {
    requireMainSender(event, mainContents);
    return manager.open(parseOpenInput(input));
  });
  ipcMain.handle(C.close, (event) => {
    requireMainSender(event, mainContents);
    return manager.close();
  });
  ipcMain.handle(C.goBack, (event) => {
    requireMainSender(event, mainContents);
    return manager.goBack();
  });
  ipcMain.handle(C.goForward, (event) => {
    requireMainSender(event, mainContents);
    return manager.goForward();
  });
  ipcMain.handle(C.reload, (event) => {
    requireMainSender(event, mainContents);
    return manager.reload();
  });
  ipcMain.handle(C.getState, (event) => {
    requireMainSender(event, mainContents);
    return manager.getState();
  });
  ipcMain.handle(C.abortFill, (event) => {
    requireMainSender(event, mainContents);
    return manager.abortFill();
  });
  ipcMain.handle(C.revealField, (event, fillId: unknown) => {
    requireMainSender(event, mainContents);
    if (typeof fillId !== "string" || !/^[\w-]{1,200}$/u.test(fillId)) throw new Error("Invalid field");
    return manager.revealField(fillId);
  });
  ipcMain.handle(C.fillOpenForm, (event, jdId: unknown) => {
    requireMainSender(event, mainContents);
    if (!isId(jdId)) throw new Error("Invalid job");
    return manager.forms.fillForJob(jdId);
  });
  ipcMain.handle(C.stopFormWait, (event, jdId: unknown) => {
    requireMainSender(event, mainContents);
    if (!isId(jdId)) throw new Error("Invalid job");
    manager.forms.stopWaiting(jdId);
  });
  ipcMain.handle(C.showFormTab, (event, input: unknown) => {
    requireMainSender(event, mainContents);
    const { jdId, url } = requireRecord(input, "job");
    const address = normalizeBrowserNavigationUrl(url);
    if (!isId(jdId) || !address) throw new Error("Invalid job");
    return manager.forms.showFormTab({ jdId, url: address }, userPressed(mainContents, CLICK_MS));
  });
}

function isId(value: unknown): value is string {
  return typeof value === "string" && /^[\w-]{1,200}$/u.test(value);
}

function requireMainSender(
  event: IpcMainInvokeEvent,
  mainContents: WebContents,
): void {
  if (event.sender !== mainContents) throw new Error("Unauthorized browser IPC sender");
}

function parseOpenInput(value: unknown): BrowserOpenInput | undefined {
  if (value === undefined) return undefined;
  const record = requireRecord(value, "browser open input");
  requireKnownKeys(record, new Set(["url", "tabId", "theme", "locale"]));
  const input: BrowserOpenInput = {};
  if (record.url !== undefined) {
    const url = normalizeBrowserNavigationUrl(record.url);
    if (!url) throw new Error("Invalid browser open URL");
    input.url = url;
  }
  if (record.tabId !== undefined) {
    if (typeof record.tabId !== "string" || !record.tabId || record.tabId.length > 200) {
      throw new Error("Invalid browser tab");
    }
    input.tabId = record.tabId;
  }
  if (record.theme !== undefined) {
    if (record.theme !== "light" && record.theme !== "dark") {
      throw new Error("Invalid browser theme");
    }
    input.theme = record.theme;
  }
  if (record.locale !== undefined) input.locale = browserLocale(record.locale);
  return input;
}

function browserLocale(value: unknown): BrowserLocale {
  if (value === "zh-CN" || value === "en-US") return value;
  throw new Error("Invalid browser locale");
}

function requireRecord(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`Invalid ${label}`);
  }
  return value as Record<string, unknown>;
}

function requireKnownKeys(record: Record<string, unknown>, allowed: Set<string>): void {
  if (Object.keys(record).some((key) => !allowed.has(key))) {
    throw new Error("Unknown browser IPC field");
  }
}
