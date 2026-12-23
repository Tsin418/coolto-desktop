import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";
import { setTimeout as delay } from "node:timers/promises";

const userData = await mkdtemp(join(tmpdir(), "coolto-first-key-"));
process.chdir(userData); // so loadLocalEnv() finds no developer .env file
(globalThis as Record<string, unknown>).__cooltoFirstKeyStub = {
  app: { getPath: () => userData, isPackaged: false, getVersion: () => "0.0.0" },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(`enc:${value}`, "utf8"),
    decryptString: (value: Buffer) => value.toString("utf8").slice(4),
  },
  dialog: {},
};
const stubSource = ["app", "safeStorage", "dialog"]
  .map((name) => `export const ${name} = globalThis.__cooltoFirstKeyStub.${name};`).join("\n");
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { KEY_SETUP_SWITCH, putStorageKeyOnDisk, runsStorageKeySetup } = await import("../src/desktop/main/first-storage-key.js");
const { LocalWorkspace } = await import("../src/desktop/main/local-workspace.js");

const localState = join(userData, "Local State");
const WITH_KEY = JSON.stringify({ os_crypt: { audit_enabled: true, encrypted_key: "RFBBUEk=" } });

after(async () => {
  process.chdir(tmpdir());
  await rm(userData, { recursive: true, force: true, maxRetries: 5 });
});

function fakeApp(input: { packaged?: boolean; switches?: string[] } = {}) {
  const calls: string[] = [];
  const app = {
    isPackaged: input.packaged ?? true, getPath: () => userData, getAppPath: () => "C:/repo",
    commandLine: { hasSwitch: (name: string) => (input.switches ?? []).includes(name) },
    whenReady: async () => { calls.push("ready"); }, quit: () => { calls.push("quit"); }, exit: () => { calls.push("exit"); },
  };
  return { calls, app: app as unknown as Parameters<typeof putStorageKeyOnDisk>[0] };
}

test("only a first start on Windows lets a second process make the key", async () => {
  const started: string[][] = [];
  const start = (args: string[]): void => { started.push(args); };
  putStorageKeyOnDisk(fakeApp().app, start, "darwin");
  putStorageKeyOnDisk(fakeApp().app, start, "linux");
  assert.equal(started.length, 0, "the keychain or keyring holds the key there");
  await writeFile(localState, WITH_KEY);
  putStorageKeyOnDisk(fakeApp().app, start, "win32");
  assert.equal(started.length, 0, "an existing profile starts as before");
  await rm(localState);
  const make = (args: string[]): void => { started.push(args); writeFileSync(localState, WITH_KEY); };
  putStorageKeyOnDisk(fakeApp().app, make, "win32");
  await rm(localState);
  putStorageKeyOnDisk(fakeApp({ packaged: false }).app, make, "win32");
  await rm(localState);
  const own = [`--${KEY_SETUP_SWITCH}`, `--user-data-dir=${userData}`];
  assert.deepEqual(started, [own, ["C:/repo", ...own]]);
});

test("the second process makes the key and quits in the way that writes it", async () => {
  const ordinary = fakeApp();
  assert.equal(runsStorageKeySetup(ordinary.app, { isEncryptionAvailable: () => true }), false);
  const helper = fakeApp({ switches: [KEY_SETUP_SWITCH] });
  const available = (): boolean => { helper.calls.push("key"); return true; };
  assert.equal(runsStorageKeySetup(helper.app, { isEncryptionAvailable: available }), true);
  await delay(5);
  assert.deepEqual(helper.calls, ["ready", "key", "quit"]);
  assert.deepEqual(ordinary.calls, []);
});

test("nothing is encrypted for good while the key is only in memory", async () => {
  putStorageKeyOnDisk(fakeApp().app, () => { throw new Error("blocked by a virus scanner"); }, "win32");
  const workspace = new LocalWorkspace();
  const opening = workspace.open();
  await delay(400);
  assert.equal(existsSync(join(userData, "sync")), false, "a kill now must not leave data that nobody can open");
  assert.equal(existsSync(join(userData, "local-desktop")), false);
  await writeFile(localState, WITH_KEY);
  await opening;
  assert.equal(existsSync(join(userData, "sync")), true);
  workspace.close();
});
