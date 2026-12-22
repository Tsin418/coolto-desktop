import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

// A power cut can leave state.coolto zero-filled, and a changed Keychain/DPAPI key makes
// it undecryptable. Either must cost the agent tasks only: the account's other services
// still build, chat still runs, and the damaged file is kept instead of overwritten.
const userData = await mkdtemp(join(tmpdir(), "coolto-harness-unreadable-"));
const decryptFailure = { enabled: false };
(globalThis as Record<string, unknown>).__cooltoHarnessUnreadableStub = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => {
      if (decryptFailure.enabled) {
        throw new Error("Error while decrypting the ciphertext provided to safeStorage.decryptString.");
      }
      return value.toString("utf8");
    },
  },
};
const stubSource = "const stub = globalThis.__cooltoHarnessUnreadableStub; export const app = stub.app; export const safeStorage = stub.safeStorage;";
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { ElectronAgentHarnessPersistence } = await import("../src/desktop/main/agent-task/electron-agent-harness-persistence.js");
const { AgentHarnessStateRepository } = await import("../src/agent-task/agent-harness-state-repository.js");
const { AgentHarnessServices } = await import("../src/agent-task/agent-harness-services.js");
const { createAgentTaskRuntime } = await import("../src/desktop/main/agent-task/create-agent-task-runner.js");
const { recentLocalDiagnostics } = await import("../src/diagnostics/local-event-log.js");
const { localScopeKey } = await import("../src/privacy/local-scope.js");

const API = "https://api.example.com";
const UNREADABLE = /Agent 任务本地状态无法读取/u;
test.after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

function harness(ownerId: string) {
  return new AgentHarnessServices(ownerId, new AgentHarnessStateRepository(
    ownerId, new ElectronAgentHarnessPersistence(API, ownerId),
  ));
}

async function buildRuntime(services: InstanceType<typeof AgentHarnessServices>) {
  const prompts: string[] = [];
  const runtime = await createAgentTaskRuntime(
    services,
    { prompt: async () => { prompts.push("prompt"); }, cancel: () => undefined, isRunning: false } as never,
    { bindSource: () => undefined, clearProjection: () => undefined } as never,
    { subscribeState: () => () => undefined, revokeWriteAccess: () => undefined } as never,
    {} as never,
    () => ({ isOpen: true }) as never,
    async () => undefined,
  );
  runtime.agentTaskScheduler.dispose();
  return { ...runtime, prompts };
}

async function damagedState(ownerId: string, damage: (file: string) => Promise<void>) {
  await harness(ownerId).tasks.create("conversation", "Watch mail");
  const file = join(userData, "agent-harness", localScopeKey(API, ownerId), "state.coolto");
  await damage(file);
  return { file, bytes: await readFile(file) };
}

async function assertAgentTasksOnlyAreUnavailable(ownerId: string, file: string, bytes: Buffer) {
  const services = harness(ownerId);
  await buildRuntime(services); // createUserServices awaits this
  const listed = await services.tasks.list().then(() => null, (error: Error) => error);
  assert.match(listed?.message ?? "", UNREADABLE);
  assert.ok(!listed?.message.includes(userData), "the error carries no local path");
  await assert.rejects(services.tasks.create("conversation", "New task"), UNREADABLE);
  assert.equal(await services.tasks.findRunningByConversation("conversation"), null,
    "chat prompts ask for a managed task first and must keep working");
  assert.deepEqual(await readFile(file), bytes, "the damaged file is kept untouched");
}

test("a zero-filled state file costs only the agent tasks and stays on disk", async () => {
  const { file, bytes } = await damagedState("owner-zero", async (path) => {
    await writeFile(path, Buffer.alloc((await readFile(path)).length));
  });
  await assertAgentTasksOnlyAreUnavailable("owner-zero", file, bytes);
  const diagnostics = recentLocalDiagnostics().filter((event) =>
    event.detail?.stage === "agent_harness_unreadable");
  assert.equal(diagnostics.length, 1, "reported once, not on every read");
  assert.equal(diagnostics[0]!.phase, "failure");
  assert.equal(diagnostics[0]!.detail?.reason, "invalid_json");
});

test("an undecryptable state file (changed system key) is handled the same way", async () => {
  const { file, bytes } = await damagedState("owner-key", async () => {
    decryptFailure.enabled = true;
  });
  try {
    await assertAgentTasksOnlyAreUnavailable("owner-key", file, bytes);
  } finally {
    decryptFailure.enabled = false;
  }
  const reasons = recentLocalDiagnostics()
    .filter((event) => event.detail?.stage === "agent_harness_unreadable")
    .map((event) => event.detail?.reason);
  assert.ok(reasons.includes("decrypt_failed"));
});

test("clearing local agent data recovers a damaged harness", async () => {
  const { file } = await damagedState("owner-clear", async (path) => {
    await writeFile(path, Buffer.alloc(16));
  });
  const services = harness("owner-clear");
  await assert.rejects(services.tasks.list(), UNREADABLE);
  await services.clearAll();
  const created = await services.tasks.create("conversation", "Watch mail again");
  assert.equal((await services.tasks.list())[0]?.id, created.id);
  assert.notDeepEqual(await readFile(file), Buffer.alloc(16));
});

test("starting over keeps the damaged file aside and gives working tasks back", async () => {
  const { file, bytes } = await damagedState("owner-reset", async (path) => {
    await writeFile(path, Buffer.alloc((await readFile(path)).length));
  });
  const services = harness("owner-reset");
  const runtime = await buildRuntime(services);
  await services.startOver();
  assert.deepEqual(await services.tasks.list(), []);
  const task = await services.tasks.create("conversation", "New task");
  assert.equal((await runtime.agentTasks.cancel(task.id)).status, "canceled");
  const kept = (await readdir(join(file, ".."))).filter((name) => name.startsWith("state.unreadable-"));
  assert.equal(kept.length, 1);
  assert.deepEqual(await readFile(join(file, "..", kept[0]!)), bytes);
});

test("starting over never touches a state that can be read", async () => {
  const services = harness("owner-healthy");
  const task = await services.tasks.create("conversation", "Watch mail");
  await services.startOver();
  await harness("owner-healthy").startOver();
  assert.deepEqual((await harness("owner-healthy").tasks.list()).map((value) => value.id), [task.id]);
});
