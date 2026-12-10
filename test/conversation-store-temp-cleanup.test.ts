import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

// A failed or interrupted save must not leave conversation text behind in a
// `<id>.coolto.<uuid>.tmp` file that outlives deleting the conversation.
const userData = await mkdtemp(join(tmpdir(), "coolto-conversation-temp-"));
(globalThis as Record<string, unknown>).__cooltoConversationTempStub = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => value.toString("utf8"),
  },
};
const stubSource = "const stub = globalThis.__cooltoConversationTempStub; export const app = stub.app; export const safeStorage = stub.safeStorage;";
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { ConversationStore } = await import("../src/desktop/main/conversation-store.js");
const { writeConversationFile } = await import("../src/desktop/main/conversation-file.js");

test.after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

test("a save whose replace step fails removes its temporary file", async () => {
  const directory = join(userData, "write-failure");
  const id = randomUUID();
  const destination = join(directory, `${id}.coolto`);
  // A directory at the destination makes the final rename fail on every platform.
  await mkdir(destination, { recursive: true });
  const now = new Date().toISOString();
  await assert.rejects(writeConversationFile(destination, {
    version: 4, id, ownerId: "owner-a", title: "SECRET-123", createdAt: now, updatedAt: now,
    agentMessages: [],
  }, "https://api.example", "owner-a"));
  assert.deepEqual(await readdir(directory), [`${id}.coolto`]);
});

test("deleting a conversation also removes temporary files left by an interrupted save", async () => {
  const store = new ConversationStore("https://api.example", "owner-a");
  const { id } = await store.create();
  const other = await store.create();
  const [scope] = await readdir(join(userData, "conversations"));
  const directory = join(userData, "conversations", scope!);
  await writeFile(join(directory, `${id}.coolto.${randomUUID()}.tmp`), "我的身份证号 SECRET-123");
  await writeFile(join(directory, `${id}.coolto.${randomUUID()}.tmp`), "");
  const otherTemporary = `${other.id}.coolto.${randomUUID()}.tmp`;
  await writeFile(join(directory, otherTemporary), "other conversation");

  await store.delete(id);

  assert.deepEqual((await readdir(directory)).sort(), [`${other.id}.coolto`, otherTemporary].sort());
  assert.deepEqual((await store.list()).map((item) => item.id), [other.id]);
});
