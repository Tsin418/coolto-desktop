import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const userData = await mkdtemp(join(tmpdir(), "coolto-mailboxes-"));
let available = true;
(globalThis as Record<string, unknown>).__cooltoMailboxStub = {
  app: { getPath: () => userData, getVersion: () => "0.2.0" },
  Notification: { isSupported: () => false },
  safeStorage: {
    isEncryptionAvailable: () => available,
    encryptString: (value: string) => Buffer.from(`key:${Buffer.from(value).toString("hex")}`),
    decryptString: (value: Buffer) => {
      if (!value.toString().startsWith("key:")) throw new Error("cannot decrypt");
      return Buffer.from(value.toString().slice(4), "hex").toString();
    },
  },
};
const names = ["app", "safeStorage", "Notification", "shell", "ipcMain", "BrowserWindow", "powerMonitor", "net", "session", "dialog"];
const stubUrl = `data:text/javascript,${encodeURIComponent(
  `const s = globalThis.__cooltoMailboxStub; ${names.map((name) => `export const ${name} = s.${name};`).join(" ")} export default s;`)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { ElectronMailboxStore, mailboxesWritten } = await import("../src/desktop/main/mail-connections/mailbox/electron-mailbox-store.js");
const { MAILBOX_IPC_CHANNELS, mailboxInput, registerMailboxIpc } = await import("../src/desktop/main/mail-connections/mailbox/mailbox-ipc.js");
const { mailboxState, NO_MAILBOXES, savedMailboxes } = await import("../src/desktop/main/mail-connections/mailbox/mailbox-state.js");
test.after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

const CODE = "abcdefghijklmnop";
const connected = () => ({
  ...NO_MAILBOXES,
  mailboxes: [{ id: "m1", service: "qq", address: "me@qq.com", host: "imap.qq.com", code: CODE, cursor: null, lastCheckedAt: null, problem: null, connectedAt: "2026-12-25T00:00:00.000Z" }],
}) as never;
const files = async () => (await readdir(userData, { recursive: true, withFileTypes: true })).filter((item) => item.isFile()).map((item) => join(item.parentPath, item.name));

test("the codes are written encrypted, for one owner, and go away with the last mailbox", async () => {
  let open = true;
  const store = new ElectronMailboxStore("https://api.example", "local", () => open);
  assert.equal(await store.read(), undefined);
  await store.write(connected());
  const [file, ...more] = await files();
  assert.deepEqual(more, []);
  assert.match(file!, /mail-connections[\\/][^\\/]+[\\/]mailboxes\.coolto$/u, "a clear removes this folder");
  const raw = await readFile(file!, "utf8");
  assert.ok(!raw.includes(CODE) && !raw.includes("me@qq.com"));
  assert.equal(((await store.read()) as any).mailboxes[0].code, CODE);
  assert.equal(await new ElectronMailboxStore("https://api.example", "another", () => true).read(), undefined);

  await store.write(NO_MAILBOXES);
  assert.deepEqual(await files(), [], "nothing is left of a mailbox that was disconnected");

  // A look that ends while everything is being cleared must not bring the data back.
  open = false;
  await store.write(connected());
  await mailboxesWritten();
  assert.deepEqual(await files(), []);
});

test("without the key store of the system nothing is saved", async () => {
  available = false;
  try {
    const store = new ElectronMailboxStore("https://api.example", "local", () => true);
    assert.throws(() => store.write(connected()), /系统安全存储不可用/u);
    assert.deepEqual(await files(), []);
  } finally { available = true; }
});

test("the page can pass on only what the fields hold, and never gets a code back", async () => {
  const input = { service: "qq", address: "me@qq.com", code: CODE };
  assert.deepEqual(mailboxInput(input), input);
  for (const value of [
    undefined, "me@qq.com", { ...input, service: "nas" }, { ...input, code: 1 }, { ...input, address: "a".repeat(501) },
    { ...input, host: 993 }, { ...input, port: 143 }, { service: "qq", address: "me@qq.com" },
  ]) assert.throws(() => mailboxInput(value), Error, JSON.stringify(value));

  await new ElectronMailboxStore("https://api.example", "local", () => true).write(connected());
  const handlers = new Map<string, (event: unknown, ...values: unknown[]) => Promise<unknown>>();
  const window = { once: () => undefined, on: () => undefined, isDestroyed: () => false, webContents: { isDestroyed: () => false, send: () => undefined } };
  const undone: unknown[] = [];
  const outcomes: Record<string, object> = { u3: { status: "changed", applicationId: "a3", parts: ["note"] }, u4: { status: "undone", applicationId: "a4", removed: [], restored: [], revived: [] } };
  const notices = { undo: async (id: string) => { undone.push(id); return outcomes[id] ?? { status: "gone" }; } };
  const forgotten: string[] = [];
  const owner = { notices, apiBaseUrl: "https://api.example", ownerId: "local", applications: { list: async () => ({ items: [] }) } };
  registerMailboxIpc({ handle: (name: string, handler: never) => handlers.set(name, handler) } as never, window as never,
    { get: async () => owner, isOpen: () => true } as never, async (id) => { forgotten.push(id); throw new Error("no key store"); });
  assert.deepEqual([...handlers.keys()].sort(), [...MAILBOX_IPC_CHANNELS].sort());
  const state = await handlers.get("mailboxes:state")!({});
  assert.deepEqual((state as any).mailboxes.map((item: any) => item.address), ["me@qq.com"]);
  assert.ok(!JSON.stringify(state).includes(CODE));
  await assert.rejects(handlers.get("mailboxes:set-notify")!({}, "yes"), /邮箱设置无效/u);
  await assert.rejects(handlers.get("mailboxes:text")!({}, { id: "m1" }));
  const undo = handlers.get("mailboxes:undo-notice")!;
  await assert.rejects(undo({}, { id: "u1" }));
  await assert.rejects(undo({}, "u1", 1));
  assert.deepEqual([await undo({}, "u1", undefined), await undo({}, "u2", "n1"), undone], [{ status: "gone" }, { status: "gone" }, ["u1", "u2"]]);
  assert.equal((await undo({}, "u3") as any).status, "changed");
  assert.deepEqual(forgotten, [], "the notice still counts, and so does its sender");
  assert.deepEqual([await undo({}, "u4"), forgotten], [outcomes.u4, ["a4"]], "a reply must not go to whoever sent the wrong notice");
  await handlers.get("mailboxes:disconnect")!({}, "m1");
  assert.deepEqual(await files(), []);
});

test("mailboxes this system can no longer open are reported and kept beside the new file", async () => {
  const store = new ElectronMailboxStore("https://api.example", "lost", () => true);
  await store.write(connected());
  const file = (await files()).find((path) => path.endsWith("mailboxes.coolto"))!;
  await writeFile(file, "written with another key");
  const restarted = new ElectronMailboxStore("https://api.example", "lost", () => true);
  assert.deepEqual(mailboxState(savedMailboxes(await restarted.read()), false).lost, true);
  await restarted.write(NO_MAILBOXES);
  assert.equal(await readFile(file, "utf8"), "written with another key", "an empty state must not remove it");
  await restarted.write(connected());
  await mailboxesWritten();
  const kept = (await files()).filter((path) => /mailboxes\.unreadable-\d+\.coolto$/u.test(path));
  assert.equal(await readFile(kept[0]!, "utf8"), "written with another key");
  assert.equal(((await restarted.read()) as any).mailboxes.length, 1);
});
