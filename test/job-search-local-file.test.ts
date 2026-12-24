import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { emptySearchState } from "../src/job-search/search-state.js";

const userData = await mkdtemp(join(tmpdir(), "coolto-job-search-"));
/** The OS key in use: bytes written under another one do not decrypt. */
let osKey = "key-1";
(globalThis as Record<string, unknown>).__cooltoJobSearchStub = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(`${osKey}:${value}`, "utf8"),
    decryptString: (value: Buffer) => {
      if (!value.toString("utf8").startsWith(`${osKey}:`)) throw new Error("Error while decrypting the ciphertext.");
      return value.toString("utf8").slice(osKey.length + 1);
    },
  },
};
const stubUrl = `data:text/javascript,${encodeURIComponent("const s = globalThis.__cooltoJobSearchStub; export const app = s.app; export const safeStorage = s.safeStorage;")}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { ElectronSearchStateStore } = await import("../src/desktop/main/job-search/electron-search-state-store.js");
const { accountLocalPaths } = await import("../src/desktop/main/privacy/local-account-cleanup.js");
const { removeEveryOwnersData, setAsideLocalData } = await import("../src/desktop/main/recovery/set-aside.js");
test.after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

const API = "https://api.example";

test("followed companies that cannot be read are kept when a new list is started", async () => {
  await new ElectronSearchStateStore(API, "owner").write({ ...emptySearchState(), watch: false });
  const [scope] = await readdir(join(userData, "job-search"));
  const files = () => readdir(join(userData, "job-search", scope!));
  osKey = "key-2";
  const store = new ElectronSearchStateStore(API, "owner");
  assert.equal(await store.read(), undefined);
  assert.deepEqual(await files(), ["state.coolto"], "reading alone moves nothing");
  await store.write(emptySearchState());
  await store.write(emptySearchState());
  const names = (await files()).sort();
  assert.equal(names.length, 2);
  assert.match(names[1]!, /^state\.unreadable-\d+\.coolto$/u);
  assert.ok(await new ElectronSearchStateStore(API, "owner").read());
});

test("when the owner is unknown, every folder an account can have is moved away or cleared", async () => {
  const names = [...new Set(accountLocalPaths(API, "owner", userData).map(({ rootName }) => rootName))];
  assert.ok(names.includes("job-search"));
  const fill = () => Promise.all(names.map(async (name) => {
    await mkdir(join(userData, name), { recursive: true });
    await writeFile(join(userData, name, "file"), "x");
  }));
  await fill();
  await setAsideLocalData({ userData, apiBaseUrl: API });
  assert.deepEqual(await readdir(userData), ["unreadable-data"]);
  await fill();
  await removeEveryOwnersData(userData);
  assert.deepEqual(await readdir(userData), []);
});

test("a file of a later version is kept, not overwritten", async () => {
  const later = { ...emptySearchState(), version: 2 as unknown as 1 };
  await new ElectronSearchStateStore(API, "later-owner").write(later);
  const store = new ElectronSearchStateStore(API, "later-owner");
  assert.equal(await store.read(), undefined);
  assert.equal(store.unreadable, true);
});
