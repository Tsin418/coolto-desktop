import assert from "node:assert/strict";
import { access, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { localScopeKey } from "../src/privacy/local-scope.js";

const userData = await mkdtemp(join(tmpdir(), "coolto-calendar-clear-"));
const storage = { available: true };
(globalThis as Record<string, unknown>).__cooltoCalendarElectronStub = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => storage.available,
    encryptString: (value: string) => Buffer.from(`enc:${value}`, "utf8"),
    decryptString: (value: Buffer) => {
      const text = value.toString("utf8");
      // Like a keychain key that no longer exists: the ciphertext cannot be opened.
      if (!text.startsWith("enc:")) throw new Error("Error while decrypting the ciphertext");
      return text.slice(4);
    },
  },
};
const stubSource = "const stub = globalThis.__cooltoCalendarElectronStub; export const app = stub.app; export const safeStorage = stub.safeStorage;";
const stubUrl = `data:text/javascript,${encodeURIComponent(stubSource)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { ElectronCalendarLinkStore } = await import("../src/desktop/main/calendar/electron-calendar-link-store.js");

const API = "https://api.example";
test.after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

async function plantLinks(owner: string, content: Buffer): Promise<string> {
  const directory = join(userData, "calendar-links", localScopeKey(API, owner));
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "links.coolto"), content);
  return directory;
}

async function exists(path: string): Promise<boolean> {
  return access(path).then(() => true, () => false);
}

test("clearing local data removes a calendar mapping that can no longer be decrypted", async () => {
  const directory = await plantLinks("owner-corrupt", Buffer.from("not-decryptable"));
  const store = new ElectronCalendarLinkStore(API, "owner-corrupt");
  await assert.rejects(store.get("interview-1"), /本地 Calendar 映射已损坏/u);
  await store.clearAll();
  assert.equal(await exists(directory), false);
  assert.equal(await store.get("interview-1"), null);
});

test("clearing local data removes a mapping written for another owner", async () => {
  const foreign = JSON.stringify({ scopeDigest: "other", ownerId: "someone-else", value: { version: 1, links: [] } });
  const directory = await plantLinks("owner-foreign", Buffer.from(`enc:${foreign}`));
  await new ElectronCalendarLinkStore(API, "owner-foreign").clearAll();
  assert.equal(await exists(directory), false);
});

test("clearing local data works while secure storage is unavailable", async () => {
  const directory = await plantLinks("owner-locked", Buffer.from("enc:{}"));
  storage.available = false;
  try {
    await new ElectronCalendarLinkStore(API, "owner-locked").clearAll();
  } finally {
    storage.available = true;
  }
  assert.equal(await exists(directory), false);
});
