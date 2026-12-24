import { mkdtemp, rm } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after } from "node:test";

import type { LocalSyncStore as Store } from "../../src/desktop/main/sync/local-sync-store.js";

/** The real local store (SQLite and codec) with only the Electron surface stubbed. */
const userData = await mkdtemp(join(tmpdir(), "coolto-tracker-store-"));
const opened = new Set<Store>();
// Windows refuses to delete a database that is still open.
after(async () => {
  for (const store of opened) { try { store.close(); } catch { /* the test closed it */ } }
  await rm(userData, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

(globalThis as Record<string, unknown>).__trackerStoreElectron = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => value.toString("utf8"),
  },
};
const stubUrl = `data:text/javascript,${encodeURIComponent(
  "const s = globalThis.__trackerStoreElectron; export const app = s.app; " +
  "export const safeStorage = s.safeStorage; export const shell = {}; export const dialog = {}; " +
  "export default s;",
)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { LocalSyncStore } = await import("../../src/desktop/main/sync/local-sync-store.js");

export const ready = async (): Promise<void> => undefined;
export const noop = (): undefined => undefined;

export async function openStore(): Promise<Store> {
  const store = await LocalSyncStore.open("local://desktop", `user-${Math.random().toString(16).slice(2)}`);
  opened.add(store);
  return store;
}

export function putAsset(
  store: Store, entityType: "job_description" | "resume", id: string, payload: object,
): void {
  const current = store.getEntity(entityType, id);
  store.enqueue({
    operationId: crypto.randomUUID(), entityType, entityId: id,
    action: current ? "update" : "create", expectedVersion: current?.entityVersion ?? null,
    payload: { id, ...payload }, localPayload: { id, ...payload },
  });
}

export function deleteAsset(store: Store, entityType: "job_description" | "resume", id: string): void {
  const current = store.getEntity(entityType, id)!;
  store.enqueue({
    operationId: crypto.randomUUID(), entityType, entityId: id, action: "delete",
    expectedVersion: current.entityVersion, payload: {}, localPayload: structuredClone(current.payload),
  });
}
