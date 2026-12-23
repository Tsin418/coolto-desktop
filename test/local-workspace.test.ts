import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";

const userData = await mkdtemp(join(tmpdir(), "coolto-workspace-"));
process.chdir(userData); // so loadLocalEnv() finds no developer .env file
(globalThis as Record<string, unknown>).__cooltoWorkspaceStub = {
  app: { getPath: () => userData, isPackaged: false, getVersion: () => "0.0.0" },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(`enc:${value}`, "utf8"),
    decryptString: (value: Buffer) => {
      const text = value.toString("utf8");
      if (!text.startsWith("enc:")) throw new Error("Error while decrypting the ciphertext provided to safeStorage.decryptString.");
      return text.slice(4);
    },
  },
  dialog: {},
};
const stubSource = ["app", "safeStorage", "dialog"]
  .map((name) => `export const ${name} = globalThis.__cooltoWorkspaceStub.${name};`).join("\n");
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);
const requests: string[] = [];
globalThis.fetch = (async (input: string | URL | Request) => {
  requests.push(String(input instanceof Request ? input.url : input));
  throw new TypeError("fetch failed");
}) as typeof fetch;

const { LocalWorkspace } = await import("../src/desktop/main/local-workspace.js");
const { removeHostedLeftovers } = await import("../src/desktop/main/hosted-leftovers.js");

after(async () => {
  process.chdir(tmpdir());
  await rm(userData, { recursive: true, force: true, maxRetries: 5 });
});

test("the same workspace opens again after it was closed, and nothing is sent anywhere", async () => {
  const workspace = new LocalWorkspace();
  assert.throws(() => workspace.requireOwner(), /尚未就绪/u);
  const owner = await workspace.open();
  assert.equal(await workspace.open(), owner, "a reload keeps the open database");
  assert.ok(workspace.requireStore());
  workspace.close();
  assert.throws(() => workspace.requireStore(), /尚未就绪/u);
  assert.equal(await workspace.ownerId(), owner.id);
  assert.deepEqual(await workspace.open(), owner);
  assert.ok(workspace.requireStore());
  workspace.close();
  assert.deepEqual(requests, []);
  assert.equal(existsSync(join(userData, "auth")), false, "no sign-in is stored");
});

test("a clear removes what older versions kept for their server, and only that", async () => {
  const workspace = new LocalWorkspace();
  await workspace.open();
  for (const name of ["auth", "privacy"]) await mkdir(join(userData, name), { recursive: true });
  const leftovers = ["auth/session.coolto", "privacy/consent.coolto", "privacy/deletion-1.coolto", "sync/device-identities.coolto"];
  for (const name of leftovers) await writeFile(join(userData, name), "not readable any more");
  const kept = (await readdir(join(userData, "sync"))).filter((name) => !name.includes("."));
  await removeHostedLeftovers(userData);
  assert.deepEqual(leftovers.filter((name) => existsSync(join(userData, name))), []);
  assert.deepEqual(await readdir(join(userData, "sync")), kept);
  await removeHostedLeftovers(userData);
  workspace.close();
});

// A sync key that no longer decrypts (DPAPI master key changed on Windows, Keychain
// item replaced on macOS) fails startup. A renderer reload used to get the cached user
// back and open a workspace whose every service call failed.
test("two parts of the app that open the data at the same moment both get it", async () => {
  const workspace = new LocalWorkspace();
  const lists = await Promise.all([1, 2, 3].map(async () => {
    await workspace.open();
    return workspace.requireStore().listReadableEntities("user_profile").entities.length;
  }));
  assert.deepEqual(lists, [0, 0, 0]);
  workspace.close();
});

test("a database that does not open leaves no owner for a reload to reuse", async () => {
  const syncRoot = join(userData, "sync");
  const [scope] = await readdir(syncRoot);
  await writeFile(join(syncRoot, scope!, "payload-key.coolto"), "garbage");

  const workspace = new LocalWorkspace();
  await assert.rejects(workspace.open(), /decrypting/);
  await assert.rejects(workspace.open(), /decrypting/);
  assert.throws(() => workspace.requireOwner());
  workspace.close();
});
