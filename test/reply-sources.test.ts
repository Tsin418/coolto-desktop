// The recruiter's address and the mail subject were readable in the window's storage.
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

registerHooks({
  resolve: (specifier, context, next) => specifier === "electron"
    ? { url: "data:text/javascript,export const app = globalThis.replyApp; export const safeStorage = globalThis.replyCipher;", shortCircuit: true }
    : next(specifier, context),
});
const userData = await mkdtemp(join(tmpdir(), "reply-ipc-"));
(globalThis as any).replyApp = { getPath: () => userData };
/** Stands in for the system's encryption: the bytes on disk do not read as the text. */
const cipher = {
  isEncryptionAvailable: () => true,
  encryptString: (value: string) => Buffer.from(value, "utf8").map((byte) => byte ^ 0x5a),
  decryptString: (value: Buffer) => Buffer.from(value.map((byte) => byte ^ 0x5a)).toString("utf8"),
};
(globalThis as any).replyCipher = cipher;
const { MAX_REPLY_SOURCES, ReplySourceStore, parseReplyEntries, parseReplySource } =
  await import("../src/desktop/main/reply-sources/reply-source-store.js");
const { accountLocalPaths } = await import("../src/desktop/main/privacy/local-account-cleanup.js");

const source = (to: string) => ({ to, subject: "面试邀请", noReply: false });
async function store(over: Record<string, unknown> = {}) {
  const directory = await mkdtemp(join(tmpdir(), "reply-sources-"));
  const file = {
    path: join(directory, "sources.coolto"), apiBaseUrl: "local://desktop", ownerId: "owner", cipher,
    isOpen: () => true, ...over,
  };
  return { file, store: new ReplySourceStore(file), done: () => rm(directory, { recursive: true, force: true }) };
}

test("an address is kept encrypted, for its owner only, and goes with its application", async () => {
  const { file, store: kept, done } = await store();
  await kept.remember("a", source("hr@xinghe.com"));
  const disk = await readFile(file.path, "utf8");
  assert.ok(!disk.includes("hr@xinghe.com") && !disk.includes("面试邀请"));
  assert.deepEqual(await new ReplySourceStore(file).get("a"), source("hr@xinghe.com"));
  assert.equal(await new ReplySourceStore({ ...file, ownerId: "someone else" }).get("a"), undefined);
  const restore = await kept.remove("a");
  assert.equal(await kept.get("a"), undefined);
  await restore();
  assert.deepEqual(await kept.get("a"), source("hr@xinghe.com"));
  await done();
});

test("old entries go behind the newer ones, and only the latest are kept", async () => {
  const { store: kept, done } = await store();
  await kept.remember("a", source("new@xinghe.com"));
  await kept.adopt([["a", source("old@xinghe.com")], ...Array.from({ length: MAX_REPLY_SOURCES },
    (_, index) => [`b${index}`, source("x@y.com")] as [string, ReturnType<typeof source>])]);
  assert.equal((await kept.get("a"))!.to, "new@xinghe.com");
  assert.ok(await kept.get(`b${MAX_REPLY_SOURCES - 2}`));
  assert.equal(await kept.get(`b${MAX_REPLY_SOURCES - 1}`), undefined);
  await done();
});

test("nothing is written without encryption or once the data is being cleared, and that is an error", async () => {
  for (const over of [{ isOpen: () => false }, { cipher: { ...cipher, isEncryptionAvailable: () => false } }]) {
    const { file, store: kept, done } = await store(over);
    await assert.rejects(kept.adopt([["a", source("hr@xinghe.com")]]));
    await assert.rejects(readFile(file.path), { code: "ENOENT" });
    await done();
  }
});

test("what the window sends is checked, and clearing local data covers the folder", () => {
  assert.throws(() => parseReplySource({ to: "not an address", subject: "", noReply: false }));
  assert.throws(() => parseReplySource({ to: "a@b.com", subject: "x".repeat(141), noReply: false }));
  assert.deepEqual(parseReplyEntries([["a", source("a@b.com")], ["b", { to: 1 }], null]), [["a", source("a@b.com")]]);
  assert.ok(accountLocalPaths("local://desktop", "owner", "data").some(({ rootName }) => rootName === "reply-sources"));
});

test("deleting an application takes its address along, and undoing brings it back", async () => {
  const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
  const there = new Set(["a"]);
  const owner = {
    apiBaseUrl: "local://desktop", ownerId: "owner",
    applications: { getApplication: async (id: string) => { if (!there.has(id)) throw new Error("没有这条投递"); } },
  };
  const { registerReplySourceIpc } = await import("../src/desktop/main/reply-sources/reply-source-ipc.js");
  const registered = registerReplySourceIpc(
    { handle: (channel: string, run: any) => { handlers.set(channel, run); } } as never,
    { get: async () => owner as never, isOpen: () => true },
  );
  const call = (channel: string, ...args: unknown[]) => handlers.get(`reply-sources:${channel}`)!({}, ...args);
  await call("adopt", [["a", source("hr@xinghe.com")], ["gone", source("x@y.com")]]);
  assert.equal(await call("get", "gone"), undefined, "its application was deleted before");
  await assert.rejects(async () => call("remember", "a", { to: "not an address" }));

  let others = false;
  const restore = await registered.dropWith("a", Promise.resolve(async () => { others = true; }));
  assert.equal(await call("get", "a"), undefined);
  await restore();
  assert.ok(others);
  assert.deepEqual(await call("get", "a"), source("hr@xinghe.com"));

  // Its message was saved by mistake and undone.
  await registered.forget("a");
  assert.equal(await call("get", "a"), undefined);
  await rm(userData, { recursive: true, force: true });
});

test("the old copy in the window goes only once the host has it", async () => {
  const kept = new Map([["coolto-reply-sources", JSON.stringify([["a", source("hr@xinghe.com")]])]]);
  (globalThis as any).localStorage = {
    getItem: (key: string) => kept.get(key) ?? null, removeItem: (key: string) => { kept.delete(key); },
  };
  // A computed path: the Node type check does not know the renderer's aliases.
  const memory = await import(new URL("../src/desktop/renderer/src/reply/reply-memory.ts", import.meta.url).href);
  const adopted: unknown[] = [];
  let works = false;
  const api = { replySources: {
    adopt: async (entries: unknown[]) => { if (!works) throw new Error("存不下"); adopted.push(...entries); },
    get: async () => undefined,
  } };
  await memory.moveOldSources(api);
  assert.equal(kept.size, 1);
  works = true;
  await memory.moveOldSources(api);
  assert.equal(kept.size, 0);
  assert.equal(adopted.length, 1);
});
