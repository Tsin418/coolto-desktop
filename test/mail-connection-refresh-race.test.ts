import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const userData = await mkdtemp(join(tmpdir(), "coolto-mail-race-"));
(globalThis as Record<string, unknown>).__cooltoMailElectronStub = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => value.toString("utf8"),
  },
  shell: { openExternal: async () => undefined },
};
const stubSource = "const stub = globalThis.__cooltoMailElectronStub; export const app = stub.app; export const safeStorage = stub.safeStorage; export const shell = stub.shell;";
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { ElectronMailConnectionService } = await import(
  "../src/desktop/main/mail-connections/electron-mail-connection-service.js"
);
type Service = InstanceType<typeof ElectronMailConnectionService>;

test.after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

/** Outlook-like provider: every refresh rotates the refresh token, and the test decides when it returns. */
function harness(owner: string) {
  let email = "user1@example.com";
  let release: () => void = () => undefined;
  const oauth = {
    provider: (provider: "gmail" | "outlook") => ({
      provider, clientId: "client", authorizationEndpoint: "https://login.example/authorize",
      tokenEndpoint: "https://login.example/token", scopes: ["Mail.Read"],
      accountEmail: async () => email,
    }),
    // expiresIn 0 makes the next accessToken() call refresh.
    authorize: async () => ({ accessToken: `at-${email}`, refreshToken: `rt-${email}`, expiresIn: 0, scope: "Mail.Read" }),
    refresh: (input: { refreshToken: string }) => new Promise<{
      accessToken: string; refreshToken: string; expiresIn: number; scope: string;
    }>((resolve) => {
      release = () => resolve({ accessToken: "at-new", refreshToken: `${input.refreshToken}-rotated`, expiresIn: 3600, scope: "Mail.Read" });
    }),
  };
  const service: Service = new ElectronMailConnectionService("https://api.example", owner, oauth);
  return {
    service,
    useEmail: (value: string) => { email = value; },
    finishRefresh: () => release(),
    reopen: () => new ElectronMailConnectionService("https://api.example", owner, oauth).list(),
  };
}

/** Wrapped so awaiting the start does not also await the held-open refresh. */
async function startRefresh(h: ReturnType<typeof harness>, id: string): Promise<{ done: Promise<string> }> {
  const done = (await h.service.get(id)).accessToken();
  await new Promise((resolve) => setImmediate(resolve));
  return { done };
}

test("a token refresh in flight does not bring back a disconnected mailbox", async () => {
  const h = harness("owner-disconnect");
  const { id } = await h.service.connect("outlook");
  const { done: refresh } = await startRefresh(h, id);
  await h.service.disconnect(id);
  h.finishRefresh();
  await assert.rejects(refresh, /邮箱连接不存在/u);
  assert.deepEqual(await h.service.list(), []);
  assert.deepEqual(await h.reopen(), []);
});

test("a token refresh in flight does not rewrite the file after clearing local data", async () => {
  const h = harness("owner-clear");
  const { id } = await h.service.connect("outlook");
  const { done: refresh } = await startRefresh(h, id);
  await h.service.clearAll();
  h.finishRefresh();
  await refresh.catch(() => undefined);
  assert.deepEqual(await h.service.list(), []);
  assert.deepEqual(await h.reopen(), [], "the rotated refresh token must not be written back to disk");
});

test("a mailbox connected during a refresh is kept, and the rotation still lands", async () => {
  const h = harness("owner-connect");
  const first = await h.service.connect("outlook");
  const { done: refresh } = await startRefresh(h, first.id);
  h.useEmail("user2@example.com");
  await h.service.connect("outlook");
  h.finishRefresh();
  assert.equal(await refresh, "at-new");
  const emails = (await h.reopen()).map((value) => value.accountEmail).sort();
  assert.deepEqual(emails, ["user1@example.com", "user2@example.com"]);
});
