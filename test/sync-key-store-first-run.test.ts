import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

// Fake safeStorage: reversible, so the test can read back the stored key.
(globalThis as Record<string, unknown>).__cooltoSyncKeyStub = {
  isEncryptionAvailable: () => true,
  encryptString: (value: string) => Buffer.from(`enc:${value}`, "utf8"),
  decryptString: (value: Buffer) => value.toString("utf8").replace(/^enc:/u, ""),
};
const stubSource = "export const safeStorage = globalThis.__cooltoSyncKeyStub;";
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { SyncKeyStore } = await import("../src/desktop/main/sync/sync-key-store.js");

test("concurrent first opens of one sync directory share a single payload key", async () => {
  const directory = await mkdtemp(join(tmpdir(), "coolto-sync-key-"));
  try {
    const keys = await Promise.all(
      Array.from({ length: 6 }, () => new SyncKeyStore(directory).loadOrCreate()),
    );
    const distinct = new Set(keys.map((key) => key.toString("hex")));
    assert.equal(distinct.size, 1);
    const stored = (await readFile(join(directory, "payload-key.coolto"), "utf8"))
      .replace(/^enc:/u, "");
    assert.equal(Buffer.from(stored, "base64").toString("hex"), [...distinct][0]);
    assert.deepEqual(await readdir(directory), ["payload-key.coolto"]);
    const reopened = await new SyncKeyStore(directory).loadOrCreate();
    assert.equal(reopened.toString("hex"), [...distinct][0]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
