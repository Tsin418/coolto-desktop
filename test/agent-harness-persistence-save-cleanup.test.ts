import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

// When the final rename fails (Windows: antivirus or a backup tool holds state.coolto
// open), the encrypted temporary copy must not be left behind next to it.
const userData = await mkdtemp(join(tmpdir(), "coolto-harness-save-"));
(globalThis as Record<string, unknown>).__cooltoHarnessSaveStub = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => value.toString("utf8"),
  },
};
const stubSource = "const stub = globalThis.__cooltoHarnessSaveStub; export const app = stub.app; export const safeStorage = stub.safeStorage;";
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { ElectronAgentHarnessPersistence } = await import("../src/desktop/main/agent-task/electron-agent-harness-persistence.js");
const { emptyAgentHarnessState } = await import("../src/agent-task/agent-harness-state.js");
const { localScopeKey } = await import("../src/privacy/local-scope.js");

const API = "https://api.example.com";
test.after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

test("a failed rename does not leave the harness state temp file behind", async () => {
  const persistence = new ElectronAgentHarnessPersistence(API, "owner-a");
  const directory = join(userData, "agent-harness", localScopeKey(API, "owner-a"));
  // A directory at the destination makes rename fail on both Windows and macOS.
  await mkdir(join(directory, "state.coolto"), { recursive: true });
  await assert.rejects(persistence.save(emptyAgentHarnessState("owner-a")));
  assert.deepEqual((await readdir(directory)).filter((name) => name.endsWith(".tmp")), []);
});

test("a successful save still leaves only the state file", async () => {
  const persistence = new ElectronAgentHarnessPersistence(API, "owner-b");
  const directory = join(userData, "agent-harness", localScopeKey(API, "owner-b"));
  await persistence.save(emptyAgentHarnessState("owner-b"));
  assert.deepEqual(await readdir(directory), ["state.coolto"]);
  assert.equal((await persistence.load())?.ownerId, "owner-b");
});
