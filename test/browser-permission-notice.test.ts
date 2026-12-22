import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

type Handler = (contents: { getURL(): string }, permission: string,
  callback: (granted: boolean) => void, details?: { mediaTypes?: string[] }) => void;
const stub: { ask?: Handler } = {};
(globalThis as Record<string, unknown>).__cooltoPermissionStub = {
  session: { fromPartition: () => ({
    setPermissionCheckHandler: () => undefined,
    setPermissionRequestHandler: (handler: Handler) => { stub.ask = handler; },
  }) },
};
const stubUrl = `data:text/javascript,${encodeURIComponent(
  "export const session = globalThis.__cooltoPermissionStub.session;")}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { getBrowserSession } = await import("../src/desktop/main/browser/browser-session.js");
const { BrowserPermissionStatusBridge } = await import(
  "../src/desktop/main/browser/browser-permission-status-bridge.js");
getBrowserSession();

function ask(url: string, permission: string, mediaTypes?: string[]): boolean | undefined {
  let answer: boolean | undefined;
  stub.ask!({ getURL: () => url }, permission, (granted) => { answer = granted; },
    mediaTypes ? { mediaTypes } : {});
  return answer;
}

const JOBS = "https://jobs.example/list";

test("a refused permission is explained once per site, not on every page", () => {
  let pushes = 0;
  const bridge = new BrowserPermissionStatusBridge(() => { pushes += 1; });
  assert.equal(ask(JOBS, "geolocation"), false);
  assert.equal(bridge.get(JOBS)?.permission, "geolocation");
  bridge.dismiss();
  assert.equal(ask("https://jobs.example/job/2", "geolocation"), false, "still refused");
  assert.equal(bridge.get("https://jobs.example/job/2"), null);
  assert.equal(pushes, 1);
  ask("https://other.example/", "geolocation");
  assert.equal(bridge.get("https://other.example/")?.origin, "https://other.example");
  ask(JOBS, "notifications");
  assert.equal(bridge.get(JOBS)?.permission, "notifications");
  bridge.dispose();
});

test("the notice is only shown on the site that asked", () => {
  const bridge = new BrowserPermissionStatusBridge(() => undefined);
  ask(JOBS, "geolocation");
  assert.equal(bridge.get("https://mail.example/inbox"), null);
  assert.equal(bridge.get("https://jobs.example.other.example/"), null);
  assert.equal(bridge.get(undefined), null);
  assert.equal(bridge.get("https://jobs.example/apply")?.permission, "geolocation");
  bridge.dispose();
});

test("a camera or microphone request is named, not called a site permission", () => {
  const bridge = new BrowserPermissionStatusBridge(() => undefined);
  ask(JOBS, "media", ["video"]);
  assert.equal(bridge.get(JOBS)?.permission, "camera");
  ask(JOBS, "media", ["audio"]);
  assert.equal(bridge.get(JOBS)?.permission, "microphone");
  ask("https://meet.example/", "media", ["audio", "video"]);
  assert.equal(bridge.get("https://meet.example/")?.permission, "camera");
  bridge.dispose();
});
