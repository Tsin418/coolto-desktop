import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const userData = await mkdtemp(join(tmpdir(), "coolto-conversation-serial-"));
(globalThis as Record<string, unknown>).__cooltoConversationElectronStub = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => value.toString("utf8"),
  },
};
const stubSource = "const stub = globalThis.__cooltoConversationElectronStub; export const app = stub.app; export const safeStorage = stub.safeStorage;";
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { ConversationStore } = await import("../src/desktop/main/conversation-store.js");

test.after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

test("concurrent conversation updates all survive instead of overwriting each other", async () => {
  const store = new ConversationStore("https://api.example", "owner-a");
  const { id } = await store.create();
  const now = new Date().toISOString();
  await Promise.all([
    store.addResumeArtifact(id, { artifactId: "resume-a", checkpointId: null, title: "简历", createdAt: now }),
    store.rename(id, "字节后端"),
    store.saveRunTerminal(id, { status: "completed", message: null, artifactId: null, canContinue: false, updatedAt: now }),
  ]);
  const detail = await store.get(id);
  assert.equal(detail.title, "字节后端");
  assert.deepEqual(detail.resumeArtifacts?.map((artifact) => artifact.artifactId), ["resume-a"]);
  assert.equal(detail.lastRun?.status, "completed");
});

test("a write already in flight cannot resurrect a deleted conversation", async () => {
  const store = new ConversationStore("https://api.example", "owner-a");
  const { id } = await store.create();
  await Promise.allSettled([store.rename(id, "临时"), store.delete(id)]);
  await assert.rejects(store.get(id), /对话不存在/u);
});
