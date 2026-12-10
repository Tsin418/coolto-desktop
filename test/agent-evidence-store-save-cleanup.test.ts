import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

// When the final rename fails (Windows: another process holds the destination open),
// the encrypted temporary copy must not be left behind in the evidence folder.
const userData = await mkdtemp(join(tmpdir(), "coolto-evidence-save-"));
const stub = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => value.toString("utf8"),
  },
  nextId: undefined as string | undefined,
};
(globalThis as Record<string, unknown>).__cooltoEvidenceSaveStub = stub;
const electronSource = "const stub = globalThis.__cooltoEvidenceSaveStub; export const app = stub.app; export const safeStorage = stub.safeStorage;";
const uuidSource = "export function uuidV7() { return globalThis.__cooltoEvidenceSaveStub.nextId ?? globalThis.crypto.randomUUID(); }";
const electronUrl = `data:text/javascript,${encodeURIComponent(electronSource)}`;
const uuidUrl = `data:text/javascript,${encodeURIComponent(uuidSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(electronUrl)}, shortCircuit: true };
  if (specifier.endsWith("/uuid-v7.js")) return { url: ${JSON.stringify(uuidUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { ElectronAgentEvidenceStore } = await import("../src/desktop/main/agent-task/electron-agent-evidence-store.js");
const { localScopeKey } = await import("../src/privacy/local-scope.js");

const API = "https://api.example.com";
const BLOCKED_ID = "01a26061-0000-7000-8000-0000000000aa";
test.after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

test("a failed rename does not leave the evidence temp file behind", async () => {
  const store = new ElectronAgentEvidenceStore(API, "owner-a");
  const directory = join(userData, "agent-evidence", localScopeKey(API, "owner-a"));
  // A directory at the destination makes rename fail on both Windows and macOS.
  await mkdir(join(directory, `${BLOCKED_ID}.coolto`), { recursive: true });
  stub.nextId = BLOCKED_ID;
  try {
    await assert.rejects(store.save({
      taskId: "task", runId: "run", kind: "connector_payload", payloadHash: "hash",
      payload: { body: "secret" }, createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    }));
  } finally {
    stub.nextId = undefined;
  }
  assert.deepEqual((await readdir(directory)).filter((name) => name.endsWith(".tmp")), []);
});
