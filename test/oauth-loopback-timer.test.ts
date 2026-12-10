import assert from "node:assert/strict";
import { register } from "node:module";
import test, { mock } from "node:test";

// The loopback module imports Electron's shell; every test passes its own opener.
(globalThis as Record<string, unknown>).__cooltoOAuthLoopbackStub = {
  shell: { openExternal: async () => { throw new Error("unexpected shell.openExternal"); } },
};
const stubSource = "export const shell = globalThis.__cooltoOAuthLoopbackStub.shell;";
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { runOAuthLoopback } = await import("../src/desktop/main/mail-connections/oauth-loopback.js");
const FIVE_MINUTES = 300_000;
const unhandled: unknown[] = [];
process.on("unhandledRejection", (reason) => { unhandled.push(reason); });

function connect(override: Partial<Parameters<typeof runOAuthLoopback>[0]>) {
  return runOAuthLoopback({
    authorizationEndpoint: "https://login.example/authorize",
    tokenEndpoint: "https://login.example/token",
    clientId: "client", scopes: ["Mail.Read"],
    openExternal: async () => undefined,
    ...override,
  });
}

async function drainRejections(): Promise<void> {
  // unhandledRejection is reported once the microtask queue drains.
  for (let index = 0; index < 3; index += 1) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

test.beforeEach(() => {
  unhandled.length = 0;
  mock.timers.enable({ apis: ["setTimeout"] });
});
test.afterEach(() => { mock.timers.reset(); });

test("a browser that cannot be opened stops the 5-minute timer instead of rejecting later", async () => {
  await assert.rejects(connect({
    openExternal: async () => { throw new Error("Failed to open: no application associated"); },
  }), /Failed to open/u);
  mock.timers.tick(FIVE_MINUTES);
  await drainRejections();
  assert.deepEqual(unhandled.map(String), []);
});

test("an invalid authorization endpoint stops the 5-minute timer instead of rejecting later", async () => {
  await assert.rejects(connect({ authorizationEndpoint: "not a url" }), /Invalid URL/u);
  mock.timers.tick(FIVE_MINUTES);
  await drainRejections();
  assert.deepEqual(unhandled.map(String), []);
});

test("a sign-in nobody finishes still times out after 5 minutes", async () => {
  let opened = "";
  let markOpened!: () => void;
  const browserOpened = new Promise<void>((resolve) => { markOpened = resolve; });
  let settled = false;
  const outcome = connect({ openExternal: async (url) => { opened = url; markOpened(); } })
    .then(() => "resolved", (error: Error) => error.message)
    .finally(() => { settled = true; });
  await browserOpened;
  assert.match(opened, /^https:\/\/login\.example\/authorize\?/u);
  mock.timers.tick(FIVE_MINUTES - 1);
  await drainRejections();
  assert.equal(settled, false);
  mock.timers.tick(1);
  assert.equal(await outcome, "OAuth authorization timed out");
  await drainRejections();
  assert.deepEqual(unhandled.map(String), []);
});
