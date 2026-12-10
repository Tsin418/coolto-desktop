import assert from "node:assert/strict";
import { access, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

// A power cut, a DPAPI/Keychain key change or a newer app version can leave one
// conversation file unreadable. It must not hide every other conversation.
const userData = await mkdtemp(join(tmpdir(), "coolto-conversation-damaged-"));
(globalThis as Record<string, unknown>).__cooltoConversationDamagedStub = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => {
      // Mirrors Electron 43 on Windows: "" decrypts to "", zero-filled bytes throw.
      if (value.length > 0 && value.every((byte) => byte === 0)) {
        throw new Error("Error while decrypting the ciphertext provided to safeStorage.decryptString.");
      }
      return value.toString("utf8");
    },
  },
};
const stubSource = "const stub = globalThis.__cooltoConversationDamagedStub; export const app = stub.app; export const safeStorage = stub.safeStorage;";
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { ConversationStore } = await import("../src/desktop/main/conversation-store.js");
const { localScopeDigest } = await import("../src/privacy/local-scope.js");
const { recentLocalDiagnostics } = await import("../src/diagnostics/local-event-log.js");

test.after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

const exists = (path: string) => access(path).then(() => true, () => false);

test("damaged conversation files are skipped, kept on disk, and can still be deleted", async () => {
  const store = new ConversationStore("https://api.example", "owner-a");
  const healthyA = await store.create();
  await store.rename(healthyA.id, "字节后端");
  const healthyB = await store.create();
  await store.rename(healthyB.id, "腾讯前端");
  const bad = await Promise.all([1, 2, 3, 4].map(() => store.create()));
  const [scope] = await readdir(join(userData, "conversations"));
  const directory = join(userData, "conversations", scope!);
  const fileOf = (id: string) => join(directory, `${id}.coolto`);

  const healthyText = await readFile(fileOf(healthyA.id));
  await writeFile(fileOf(bad[0]!.id), Buffer.alloc(0));
  await writeFile(fileOf(bad[1]!.id), Buffer.alloc(512));
  await writeFile(fileOf(bad[2]!.id), healthyText.subarray(0, Math.floor(healthyText.length / 2)));
  await writeFile(fileOf(bad[3]!.id), JSON.stringify({
    scopeDigest: localScopeDigest("https://api.example", "owner-a"),
    ownerId: "owner-a",
    value: { version: 99, id: bad[3]!.id },
  }));

  const listed = await store.list();
  assert.deepEqual(listed.map((item) => item.title).sort(), ["字节后端", "腾讯前端"].sort());
  await store.list();
  for (const item of bad) assert.equal(await exists(fileOf(item.id)), true);

  const diagnostics = recentLocalDiagnostics().filter((event) =>
    event.detail?.stage === "conversation_unreadable");
  assert.equal(diagnostics.length, bad.length, "one diagnostic per damaged file, not per list call");
  for (const event of diagnostics) {
    assert.equal(JSON.stringify(event).includes(userData), false);
  }

  await assert.rejects(store.get(bad[1]!.id));
  await store.delete(bad[1]!.id);
  assert.equal(await exists(fileOf(bad[1]!.id)), false);
  await store.delete(bad[0]!.id);
  assert.equal(await exists(fileOf(bad[0]!.id)), false);
  assert.equal((await store.list()).length, 2);
  assert.equal((await store.get(healthyB.id)).title, "腾讯前端");

  await assert.rejects(store.delete("../../escape"), /无效的对话 ID/u);
  await assert.rejects(store.delete(bad[1]!.id), /对话不存在/u);
});
