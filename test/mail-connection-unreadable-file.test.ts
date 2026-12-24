import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const userData = await mkdtemp(join(tmpdir(), "coolto-mail-unreadable-"));
/** The OS key in use: bytes written under another one do not decrypt. */
let osKey = "key-1";
let encryption = true;
(globalThis as Record<string, unknown>).__cooltoMailUnreadableStub = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => encryption,
    encryptString: (value: string) => Buffer.from(`${osKey}:${value}`, "utf8"),
    decryptString: (value: Buffer) => {
      const text = value.toString("utf8");
      if (!text.startsWith(`${osKey}:`)) throw new Error("Error while decrypting the ciphertext provided to safeStorage.decryptString.");
      return text.slice(osKey.length + 1);
    },
  },
  shell: { openExternal: async () => undefined },
};
const stubSource = "const s = globalThis.__cooltoMailUnreadableStub; export const app = s.app; export const safeStorage = s.safeStorage; export const shell = s.shell;";
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { ElectronMailConnectionService } = await import(
  "../src/desktop/main/mail-connections/electron-mail-connection-service.js"
);
const { MailOAuthClientFile } = await import("../src/desktop/main/mail-connections/mail-oauth-client-file.js");
test.after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

const oauth = {
  provider: (provider: "gmail" | "outlook") => ({
    provider, clientId: "client", authorizationEndpoint: "https://login.example/authorize",
    tokenEndpoint: "https://login.example/token", scopes: ["Mail.Read"],
    accountEmail: async () => `${provider}@example.com`,
  }),
  authorize: async () => ({ accessToken: "at", refreshToken: "rt", expiresIn: 3600, scope: "Mail.Read" }),
  refresh: async () => { throw new Error("not used"); },
};
const open = (owner: string) => new ElectronMailConnectionService("https://api.example", owner, oauth);

async function storedFile(run: () => Promise<unknown>): Promise<string> {
  const root = join(userData, "mail-connections");
  const before = new Set(await readdir(root).catch(() => []));
  await run();
  const scope = (await readdir(root)).find((name) => !before.has(name));
  return join(root, scope!, "connections.coolto");
}

test("a mailbox can be connected again after the OS key changed", async () => {
  osKey = "key-1";
  let oldId = "";
  await storedFile(async () => { oldId = (await open("owner-key").connect("gmail")).id; });
  osKey = "key-2";
  const restarted = open("owner-key");
  // Settings loads providers and connections together: a throwing list hid the 连接 buttons.
  assert.deepEqual(await restarted.list(), []);
  assert.equal((await restarted.providers()).every((item) => item.lost), true, "Settings says why nothing is connected");
  await assert.rejects(restarted.get(oldId), /重新连接邮箱/u);
  await assert.rejects(restarted.disconnect(oldId), /重新连接邮箱/u);

  assert.equal((await restarted.connect("gmail")).accountEmail, "gmail@example.com");
  assert.equal((await restarted.list()).length, 1);
  assert.equal((await open("owner-key").list()).length, 1, "the new file is readable after a restart");
});

test("connections come back when the key does, as long as nothing was connected meanwhile", async () => {
  osKey = "key-1";
  const path = await storedFile(() => open("owner-back").connect("outlook"));
  const bytes = await readFile(path);
  osKey = "key-2";
  const service = open("owner-back");
  assert.deepEqual(await service.list(), []);
  assert.deepEqual(await readFile(path), bytes, "looking must not touch the file");
  osKey = "key-1";
  assert.deepEqual((await service.list()).map((value) => value.accountEmail), ["outlook@example.com"]);
});

test("a truncated file does not block connecting either", async () => {
  osKey = "key-1";
  const path = await storedFile(() => open("owner-cut").connect("gmail"));
  await writeFile(path, "");
  const restarted = open("owner-cut");
  await restarted.connect("outlook");
  const beside = (await readdir(join(path, ".."))).filter((name) => /^connections\.unreadable-\d+\.coolto$/u.test(name));
  assert.equal(beside.length, 1, "the file that could not be opened is kept");
  assert.deepEqual((await restarted.list()).map((value) => value.accountEmail), ["outlook@example.com"]);
});

test("a file that cannot be opened right now is not replaced", async () => {
  osKey = "key-1";
  const path = await storedFile(() => open("owner-locked").connect("gmail"));
  await rm(path);
  await mkdir(path); // reading a directory fails with EISDIR/EPERM, as a locked file fails with EBUSY
  await assert.rejects(open("owner-locked").connect("outlook"), /EISDIR|EPERM|EACCES/u);
  await assert.rejects(open("owner-locked").list(), /EISDIR|EPERM|EACCES/u);
});

test("the saved sign-in of the app stays where it is while no new one can be written", async () => {
  osKey = "key-1";
  const client = { clientId: "mine", clientSecret: "secret" } as never;
  const root = join(userData, "mail-connections");
  const before = new Set(await readdir(root).catch(() => []));
  await new MailOAuthClientFile("https://api.example", "owner-client").set("gmail", client);
  const directory = join(root, (await readdir(root)).find((name) => !before.has(name))!);
  osKey = "key-2";
  encryption = false;
  try {
    await assert.rejects(new MailOAuthClientFile("https://api.example", "owner-client").set("outlook", client), /安全存储不可用/u);
  } finally { encryption = true; }
  assert.deepEqual(await readdir(directory), ["clients.coolto"]);
  osKey = "key-1";
  assert.deepEqual(Object.keys(await new MailOAuthClientFile("https://api.example", "owner-client").read()), ["gmail"]);
});
