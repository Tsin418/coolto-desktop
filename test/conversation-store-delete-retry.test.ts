import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { access, chmod, mkdtemp, readdir, rm } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

// Windows scanners/indexers hold files briefly. Deleting a conversation must ride
// out a short lock like saves do, and a lasting failure must not leak the path.
const userData = await mkdtemp(join(tmpdir(), "coolto-conversation-delete-"));
(globalThis as Record<string, unknown>).__cooltoConversationDeleteStub = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => value.toString("utf8"),
  },
};
const stubSource = "const stub = globalThis.__cooltoConversationDeleteStub; export const app = stub.app; export const safeStorage = stub.safeStorage;";
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { ConversationStore } = await import("../src/desktop/main/conversation-store.js");

test.after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

const exists = (path: string) => access(path).then(() => true, () => false);
const isRoot = typeof process.getuid === "function" && process.getuid() === 0;

/** Holds the file like an AV scanner does (share read, no share delete) for `ms`. */
function holdFile(path: string, ms: number): Promise<() => Promise<void>> {
  const literal = path.replaceAll("'", "''");
  const script = `$f=[System.IO.File]::Open('${literal}','Open','Read','Read'); Write-Output locked; Start-Sleep -Milliseconds ${ms}; $f.Close()`;
  const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script]);
  const exited = new Promise<void>((resolve) => child.on("exit", () => resolve()));
  return new Promise((resolve, reject) => {
    child.on("error", reject);
    child.stdout.on("data", (data) => { if (String(data).includes("locked")) resolve(() => exited); });
  });
}

async function createInScope(store: InstanceType<typeof ConversationStore>) {
  const { id } = await store.create();
  const [scope] = await readdir(join(userData, "conversations"));
  const directory = join(userData, "conversations", scope!);
  return { id, directory, target: join(directory, `${id}.coolto`) };
}

test("delete waits out a short scanner lock", { skip: process.platform !== "win32" }, async () => {
  const store = new ConversationStore("https://api.example", "owner-a");
  const { id, target } = await createInScope(store);
  const release = await holdFile(target, 300);
  try {
    await store.delete(id);
  } finally {
    await release();
  }
  assert.equal(await exists(target), false);
});

test("a delete that keeps failing reports a message without the file path", { skip: isRoot }, async () => {
  const store = new ConversationStore("https://api.example", "owner-a");
  const { id, directory, target } = await createInScope(store);
  let release: () => Promise<void> = async () => {};
  if (process.platform === "win32") release = await holdFile(target, 2500);
  else await chmod(directory, 0o555);
  let failure: unknown;
  try {
    await store.delete(id);
  } catch (error: unknown) {
    failure = error;
  } finally {
    if (process.platform !== "win32") await chmod(directory, 0o700);
    await release();
  }
  assert.ok(failure instanceof Error, "delete should fail while the file stays locked");
  assert.equal(failure.message.includes(directory), false, failure.message);
  assert.equal(failure.message.includes(userData), false, failure.message);
  assert.equal(await exists(target), true);
  await store.delete(id);
  assert.equal(await exists(target), false);
});
