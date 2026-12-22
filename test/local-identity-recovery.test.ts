import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after, beforeEach } from "node:test";

import { localDesktopIdentityPath } from "../src/desktop/main/local-desktop-identity-store.js";
import { syncScopeKey } from "../src/privacy/local-scope.js";

// identity.json holds the random user id every local directory is named after. After a power
// cut it can come back empty or zero-filled: startup then failed on every launch, and a file
// that parsed without ids silently became a new, empty workspace beside the user's real data.
let userData = "";
const root = await mkdtemp(join(tmpdir(), "coolto-identity-"));
process.chdir(root); // so loadLocalEnv() finds no developer .env file
(globalThis as Record<string, unknown>).__cooltoIdentityStub = {
  app: { getPath: () => userData, isPackaged: false, getVersion: () => "0.0.0" },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(`enc:${value}`, "utf8"),
    decryptString: (value: Buffer) => {
      const text = value.toString("utf8");
      if (!text.startsWith("enc:")) throw new Error("Error while decrypting the ciphertext provided to safeStorage.decryptString.");
      return text.slice(4);
    },
  },
  dialog: {},
};
const stubSource = ["app", "safeStorage", "dialog"]
  .map((name) => `export const ${name} = globalThis.__cooltoIdentityStub.${name};`).join("\n");
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { LocalWorkspace } = await import("../src/desktop/main/local-workspace.js");
const { ProfileSyncStore } = await import("../src/desktop/main/profile/profile-sync-store.js");

const EXPERIENCE = "0190aaaa-0000-7000-8000-0000000000e1";
let runs = 0;

beforeEach(async () => {
  userData = join(root, `run-${runs += 1}`);
  await mkdir(userData, { recursive: true });
});
after(async () => {
  process.chdir(tmpdir());
  await rm(root, { recursive: true, force: true, maxRetries: 5 });
});

const identityFile = () => localDesktopIdentityPath(userData);
const sessionFile = () => join(userData, "auth", "session.coolto");

/** First launch; `saveData` stores one experience, `readProfile` also opens the profile once. */
async function firstLaunch(options: { saveData?: boolean; readProfile?: boolean } = {}): Promise<string> {
  const workspace = new LocalWorkspace();
  try {
    const user = await workspace.open();
    const store = workspace.requireStore();
    if (options.saveData ?? true) {
      store.enqueue({ operationId: "0190aaaa-0000-7000-8000-0000000000a1", entityType: "experience",
        entityId: EXPERIENCE, action: "create", expectedVersion: null, payload: { title: "kept" } });
    }
    if (options.readProfile ?? true) {
      await new ProfileSyncStore(user.id, store, () => undefined).getUserProfile();
    }
    return user.id;
  } finally {
    workspace.close();
  }
}

/** A later launch: who the workspace belongs to, and whether the saved experience is there. */
async function relaunch(): Promise<{ userId: string; title: unknown }> {
  const workspace = new LocalWorkspace();
  try {
    const user = await workspace.open();
    return { userId: user.id, title: workspace.requireStore().getEntity("experience", EXPERIENCE)?.payload.title };
  } finally {
    workspace.close();
  }
}

/** Every other place the id is written down as itself; only the database is left. */
async function forgetCopies(): Promise<void> {
  for (const name of await readdir(userData)) {
    if (/^(?:auth|local-desktop-.+)$/u.test(name)) await rm(join(userData, name), { recursive: true });
  }
}

const DAMAGE: Array<[string, () => Promise<void>]> = [
  ["empty", async () => writeFile(identityFile(), "")],
  ["zero-filled", async () => writeFile(identityFile(), Buffer.alloc((await stat(identityFile())).size))],
  ["without ids", async () => writeFile(identityFile(), "{}")],
  ["missing", async () => rm(identityFile())],
];

for (const [name, damage] of DAMAGE) {
  test(`identity file ${name}: the next launch opens the same workspace`, async () => {
    const userId = await firstLaunch();
    await damage();
    assert.deepEqual(await relaunch(), { userId, title: "kept" });
    // The repaired file carries the later launches on its own.
    assert.equal((JSON.parse(await readFile(identityFile(), "utf8")) as { userId: string }).userId, userId);
  });

  test(`identity file ${name}, and no copy of it left: the database still tells whose data it is`, async () => {
    const userId = await firstLaunch();
    await forgetCopies();
    await damage();
    assert.deepEqual(await relaunch(), { userId, title: "kept" });
  });
}

test("the sign-in file of 0.1.27 is enough when the copy and the profile row are missing", async () => {
  const userId = await firstLaunch({ readProfile: false });
  await forgetCopies();
  await mkdir(join(userData, "auth"));
  await writeFile(sessionFile(), `enc:${JSON.stringify({
    version: 1, apiBaseUrl: "local://desktop", accessToken: "local-desktop-token",
    currentUser: { id: userId, email: "local@desktop", status: "active", deviceId: "0190aaaa-0000-7000-8000-0000000000d1" },
  })}`);
  await writeFile(identityFile(), "");
  assert.deepEqual(await relaunch(), { userId, title: "kept" });
});

test("a sign-in to another server does not name the owner of the local data", async () => {
  await firstLaunch({ readProfile: false });
  await forgetCopies();
  await mkdir(join(userData, "auth"));
  await writeFile(sessionFile(), `enc:${JSON.stringify({
    version: 1, apiBaseUrl: "https://api.example.com", accessToken: "t",
    currentUser: { id: "somebody-else", email: "a@example.com", deviceId: "d" },
  })}`);
  await writeFile(identityFile(), "");
  await assert.rejects(relaunch(), /本机身份文件已损坏/u);
});

test("saved data whose owner cannot be worked out is reported, never replaced by an empty workspace", async () => {
  await firstLaunch({ readProfile: false });
  await forgetCopies();
  await writeFile(identityFile(), "");
  const scopes = await readdir(join(userData, "sync"));
  await assert.rejects(relaunch(), /本机身份文件已损坏.*数据没有被改动/u);
  assert.deepEqual(await readdir(join(userData, "sync")), scopes);
  assert.equal(await readFile(identityFile(), "utf8"), "");
});

test("a damaged identity with nothing saved yet does not block the launch", async () => {
  await firstLaunch({ saveData: false, readProfile: false });
  await forgetCopies();
  await writeFile(identityFile(), "");
  assert.ok((await relaunch()).userId);
});

test("another account's database is not taken for the local workspace", async () => {
  const userId = await firstLaunch();
  await forgetCopies();
  await rm(identityFile());
  const local = join(userData, "sync", syncScopeKey("local://desktop", userId));
  await rename(local, join(userData, "sync", syncScopeKey("https://api.example.com", userId)));
  const next = await relaunch();
  assert.notEqual(next.userId, userId);
  assert.equal(next.title, undefined);
});

test("a lock on the identity file does not hide the workspace from its copy", async () => {
  const userId = await firstLaunch();
  // A directory in the file's place fails to read with an error other than "missing".
  await rm(identityFile());
  await mkdir(identityFile());
  assert.equal((await relaunch()).userId, userId);
  assert.ok(existsSync(identityFile()));
});
