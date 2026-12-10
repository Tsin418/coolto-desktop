import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

// Power loss can leave a zero-byte evidence file, and a DPAPI/Keychain key change makes
// one undecryptable. Evidence is a 7-day cache: such a file must not stop the startup
// sweep (which would abort loading the whole account's agent harness).
const userData = await mkdtemp(join(tmpdir(), "coolto-evidence-unreadable-"));
(globalThis as Record<string, unknown>).__cooltoEvidenceStub = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(`ENC:${value}`, "utf8"),
    decryptString: (value: Buffer) => {
      const text = value.toString("utf8");
      if (!text.startsWith("ENC:")) {
        throw new Error("Error while decrypting the ciphertext provided to safeStorage.decryptString.");
      }
      return text.slice(4);
    },
  },
};
const stubSource = "const stub = globalThis.__cooltoEvidenceStub; export const app = stub.app; export const safeStorage = stub.safeStorage;";
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { ElectronAgentEvidenceStore } = await import("../src/desktop/main/agent-task/electron-agent-evidence-store.js");
const { localScopeKey } = await import("../src/privacy/local-scope.js");

const API = "https://api.example.com";
const ZERO_BYTE = "01a26061-0000-7000-8000-000000000001";
const UNDECRYPTABLE = "01a26061-0000-7000-8000-000000000002";
const NOT_JSON = "01a26061-0000-7000-8000-000000000003";
const LOCKED = "01a26061-0000-7000-8000-000000000004";
test.after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

function evidenceInput(expiresAt: number) {
  return {
    taskId: "task", runId: "run", kind: "browser_observation" as const, payloadHash: "hash",
    payload: {}, createdAt: new Date().toISOString(), expiresAt: new Date(expiresAt).toISOString(),
  };
}

async function seed(ownerId: string) {
  const store = new ElectronAgentEvidenceStore(API, ownerId);
  const live = await store.save(evidenceInput(Date.now() + 86_400_000));
  const expired = await store.save(evidenceInput(Date.now() - 1_000));
  const directory = join(userData, "agent-evidence", localScopeKey(API, ownerId));
  await writeFile(join(directory, `${ZERO_BYTE}.coolto`), Buffer.alloc(0));
  await writeFile(join(directory, `${UNDECRYPTABLE}.coolto`), Buffer.from("not ciphertext"));
  await writeFile(join(directory, `${NOT_JSON}.coolto`), Buffer.from("ENC:{truncated", "utf8"));
  return { store, live, expired, directory };
}

test("unreadable evidence files do not stop clearExpired and are removed", async () => {
  const { store, live, expired, directory } = await seed("owner-sweep");
  // A file the OS will not let us read right now (EISDIR here, EBUSY/EPERM for a lock).
  await mkdir(join(directory, `${LOCKED}.coolto`));
  const cleared = await store.clearExpired();
  const left = (await readdir(directory)).sort();
  assert.deepEqual(left, [`${LOCKED}.coolto`, `${live.id}.coolto`].sort());
  assert.ok(!left.includes(`${expired.id}.coolto`), "the valid expired evidence is still cleared");
  assert.equal(cleared, 4);
  assert.equal((await store.read(live.id))?.id, live.id);
});

test("reading an unreadable evidence file behaves as not found", async () => {
  const { store } = await seed("owner-read");
  assert.equal(await store.read(ZERO_BYTE), undefined);
  assert.equal(await store.read(UNDECRYPTABLE), undefined);
  assert.equal(await store.read(NOT_JSON), undefined);
});
