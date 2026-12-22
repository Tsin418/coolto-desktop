import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import fsPromises, { mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { register, syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";

// payload-key.coolto decrypts every row of local-sync.sqlite. With the key file gone, opening
// the store minted a new key over the existing rows: startup "worked", then every library
// failed to load and new rows were written with a key the old ones do not match.
const userData = await mkdtemp(join(tmpdir(), "coolto-sync-key-loss-"));
(globalThis as Record<string, unknown>).__cooltoKeyLossStub = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(`enc:${value}`, "utf8"),
    decryptString: (value: Buffer) => {
      const text = value.toString("utf8");
      if (!text.startsWith("enc:")) throw new Error("Error while decrypting the ciphertext provided to safeStorage.decryptString.");
      return text.slice(4);
    },
  },
};
const stubSource = ["app", "safeStorage"]
  .map((name) => `export const ${name} = globalThis.__cooltoKeyLossStub.${name};`).join("\n");
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

// Windows refuses to delete a file another program (antivirus, indexer, backup) holds open.
let databaseHeld = false;
const removeFile = fsPromises.rm;
fsPromises.rm = async (path, options) => {
  if (databaseHeld && String(path).endsWith("local-sync.sqlite")) {
    throw Object.assign(new Error("EBUSY: resource busy or locked, unlink"), { code: "EBUSY" });
  }
  return removeFile(path, options);
};
syncBuiltinESMExports();

const { clearAccountLocalDirectories } = await import("../src/desktop/main/privacy/local-account-cleanup.js");
const { LocalSyncStore } = await import("../src/desktop/main/sync/local-sync-store.js");
const { syncScopeKey } = await import("../src/privacy/local-scope.js");
const ORIGIN = "local://desktop";
const ENTITY = "0190aaaa-0000-7000-8000-0000000000b2";

after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

const directoryOf = (owner: string) => join(userData, "sync", syncScopeKey(ORIGIN, owner));
const keyOf = (owner: string) => join(directoryOf(owner), "payload-key.coolto");

async function saveOne(owner: string): Promise<void> {
  const store = await LocalSyncStore.open(ORIGIN, owner);
  store.enqueue({ operationId: "0190aaaa-0000-7000-8000-0000000000b1", entityType: "experience",
    entityId: ENTITY, action: "create", expectedVersion: null, payload: { title: "kept" } });
  store.close();
}

test("a missing or blank key file never gets a replacement while the database holds rows", async () => {
  for (const [owner, lose] of [
    ["owner-missing", (key: string) => rm(key)],
    ["owner-empty", (key: string) => writeFile(key, "")],
    ["owner-zero-filled", async (key: string) => writeFile(key, Buffer.alloc((await stat(key)).size))],
  ] as const) {
    await saveOne(owner);
    const key = keyOf(owner);
    const original = await readFile(key);
    await lose(key);
    const lost = existsSync(key) ? await readFile(key) : undefined;
    await assert.rejects(LocalSyncStore.open(ORIGIN, owner), /密钥文件.*数据没有被改动/u, owner);
    assert.deepEqual(existsSync(key) ? await readFile(key) : undefined, lost, `${owner}: a new key was written`);
    // Putting the key back is all it takes.
    await writeFile(key, original);
    const store = await LocalSyncStore.open(ORIGIN, owner);
    assert.equal(store.getEntity("experience", ENTITY)?.payload.title, "kept");
    store.close();
  }
});

test("a key lost before anything was saved does not block the launch", async () => {
  for (const [owner, lose] of [
    ["fresh-missing", (key: string) => rm(key)],
    ["fresh-empty", (key: string) => writeFile(key, "")],
  ] as const) {
    (await LocalSyncStore.open(ORIGIN, owner)).close();
    await lose(keyOf(owner));
    await saveOne(owner);
    const store = await LocalSyncStore.open(ORIGIN, owner);
    assert.equal(store.getEntity("experience", ENTITY)?.payload.title, "kept");
    store.close();
  }
});

test("clearing keeps the key while another program holds the database file", async () => {
  for (const [owner, clear] of [
    ["locked-store", async (store: Awaited<ReturnType<typeof LocalSyncStore.open>>) => store.removeLocalDirectory()],
    ["locked-account", async (_store: unknown, id: string) => clearAccountLocalDirectories(ORIGIN, id)],
  ] as const) {
    await saveOne(owner);
    const store = await LocalSyncStore.open(ORIGIN, owner);
    store.close();
    databaseHeld = true;
    try {
      await assert.rejects(clear(store, owner), /EBUSY|仍有目录未清除/u, `${owner}: the failed clear was reported as done`);
    } finally { databaseHeld = false; }
    assert.ok((await readdir(directoryOf(owner))).includes("payload-key.coolto"),
      `${owner}: the key was deleted while the database it decrypts stayed behind`);
    const reopened = await LocalSyncStore.open(ORIGIN, owner);
    assert.equal(reopened.getEntity("experience", ENTITY)?.payload.title, "kept");
    reopened.close();
    await clear(reopened, owner);
    assert.equal(existsSync(directoryOf(owner)), false);
  }
});
