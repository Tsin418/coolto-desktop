import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";

// The open-source desktop has no sign-in form and no cloud. Signing out left a blank "could
// not initialize" screen until the app was restarted, and "sync now" reported an upload.
const userData = await mkdtemp(join(tmpdir(), "coolto-local-logout-"));
process.chdir(userData); // so loadLocalEnv() finds no developer .env file
(globalThis as Record<string, unknown>).__cooltoLocalLogoutStub = {
  app: { getPath: () => userData, isPackaged: false, getVersion: () => "0.0.0" },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => value.toString("utf8"),
  },
  dialog: {},
};
const stubSource = ["app", "safeStorage", "dialog"]
  .map((name) => `export const ${name} = globalThis.__cooltoLocalLogoutStub.${name};`).join("\n");
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { registerAuthIpc } = await import("../src/desktop/main/auth-ipc.js");
const { DesktopAuthService } = await import("../src/desktop/main/auth-service.js");
const { runSyncNow } = await import("../src/desktop/main/user-services-helpers.js");

after(async () => {
  process.chdir(tmpdir());
  await rm(userData, { recursive: true, force: true, maxRetries: 5 });
});

test("signing out reloads the page into the same local workspace", async () => {
  const events: string[] = [];
  const auth = new DesktopAuthService();
  const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
  let signedInAtReload: boolean | undefined;
  registerAuthIpc(
    { handle: (channel: string, handler: never) => handlers.set(channel, handler) } as never,
    {
      once: () => undefined,
      isDestroyed: () => false,
      webContents: {
        send: () => undefined,
        reload: () => {
          events.push("reload");
          try { auth.requireCurrentUser(); signedInAtReload = true; } catch { signedInAtReload = false; }
        },
      },
    } as never,
    auth,
    async () => { events.push("services-cleared"); },
    {} as never,
  );
  try {
    const user = await handlers.get("auth:current")!({}) as { id: string };
    await handlers.get("auth:logout")!({});
    assert.deepEqual(events, ["services-cleared", "reload"]);
    assert.equal(signedInAtReload, false, "the page reloaded before the session was closed");
    // What the reloaded page asks first.
    assert.deepEqual(await handlers.get("auth:current")!({}), user);
    assert.ok(auth.requireSyncStore());
  } finally {
    await auth.dispose();
  }
});

test("a sync request says the data is on this computer, not in a cloud", async () => {
  const auth = new DesktopAuthService();
  try {
    await auth.restore();
    const result = await runSyncNow(auth);
    assert.equal(result.ok, true);
    assert.match(result.message, /这台电脑/u);
    assert.match(result.message, /不连接.*云/u);
    assert.doesNotMatch(result.message, /已同步|同步到云端/u);
  } finally {
    await auth.dispose();
  }
});
