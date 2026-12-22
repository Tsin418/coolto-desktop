import assert from "node:assert/strict";
import { register } from "node:module";
import test, { after } from "node:test";

import type { CalendarAuthorizationStatus } from "../src/calendar/calendar-types.js";

// macOS answers a denied (or previously denied) Calendar request with granted=NO and
// no error; calendar_bridge.m turns that into {"ok":false,"error":"EventKit 操作失败"}.
const native = {
  authorization: "denied" as CalendarAuthorizationStatus,
  reply: { ok: false, error: "EventKit 操作失败" } as Record<string, unknown>,
};
(globalThis as Record<string, unknown>).__cooltoCalendarAccessStub = {
  app: { runningUnderARM64Translation: false },
  shell: { openExternal: async () => undefined },
  nativeCore: () => ({
    calendarAuthorizationStatus: () => native.authorization,
    calendarRequestAccess: async () => JSON.stringify(native.reply),
    calendarCreateEvent: async () => "{}",
    calendarUpdateEvent: async () => "{}",
    calendarCancelEvent: async () => "{}",
  }),
};
const moduleUrl = (names: string[]) => `data:text/javascript,${encodeURIComponent(
  names.map((name) => `export const ${name} = globalThis.__cooltoCalendarAccessStub.${name};`).join("\n"),
)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(moduleUrl(["app", "shell"]))}, shortCircuit: true };
  if (specifier === "../native-protection.js") return { url: ${JSON.stringify(moduleUrl(["nativeCore"]))}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const originalPlatform = process.platform;
Object.defineProperty(process, "platform", { value: "darwin" });
after(() => Object.defineProperty(process, "platform", { value: originalPlatform }));
const { NativeEventKitAdapter } = await import("../src/desktop/main/calendar/native-eventkit-adapter.js");
const adapter = new NativeEventKitAdapter();

test("a denied or restricted Calendar request resolves to that status, not a generic error", async () => {
  for (const status of ["denied", "restricted"] as const) {
    native.authorization = status;
    assert.equal(await adapter.requestAccess("write_only"), status);
  }
});

test("declining the upgrade to full access keeps the write-only grant", async () => {
  native.authorization = "write_only";
  assert.equal(await adapter.requestAccess("full_access"), "write_only");
});

test("a request that failed before the user could decide still reports the error", async () => {
  native.authorization = "not_determined";
  native.reply = { ok: false, error: "系统日历服务未响应" };
  await assert.rejects(adapter.requestAccess("write_only"), /系统日历服务未响应/u);
});

test("a granted request returns the granted status", async () => {
  native.authorization = "full_access";
  native.reply = { ok: true, status: 4 };
  assert.equal(await adapter.requestAccess("full_access"), "full_access");
});
