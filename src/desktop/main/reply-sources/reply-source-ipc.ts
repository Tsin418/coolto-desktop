/** Not part of a backup: a restored computer asks for the address again. */
import { join } from "node:path";

import { app, safeStorage, type IpcMain } from "electron";

import { localScopeKey } from "../../../privacy/local-scope.js";
import type { UserServicesResolver } from "../user-services.js";
import { parseApplicationKey, parseReplyEntries, parseReplySource, ReplySourceStore } from "./reply-source-store.js";

export const REPLY_SOURCE_IPC_CHANNELS = ["reply-sources:get", "reply-sources:remember", "reply-sources:adopt"] as const;

const stores = new Set<ReplySourceStore>();

/** A clear or a restore waits for it. */
export function replySourcesWritten(): Promise<unknown> {
  return Promise.all([...stores].map((store) => store.written()));
}

export function registerReplySourceIpc(ipcMain: IpcMain, services: Pick<UserServicesResolver, "get" | "isOpen">): {
  /** Drops the entry of a deleted application together with `rest`; the result puts both back. */
  dropWith(applicationId: string, rest: Promise<() => Promise<void>>): Promise<() => Promise<void>>;
  /** The message it came from was saved by mistake: a reply must not go to its sender. */
  forget(applicationId: string): Promise<void>;
} {
  let made: { owner: object; store: ReplySourceStore } | undefined;
  const current = async () => {
    const owner = await services.get();
    if (made?.owner !== owner) {
      const path = join(app.getPath("userData"), "reply-sources", localScopeKey(owner.apiBaseUrl, owner.ownerId), "sources.coolto");
      const store = new ReplySourceStore({
        path, apiBaseUrl: owner.apiBaseUrl, ownerId: owner.ownerId, cipher: safeStorage, isOpen: () => services.isOpen(owner),
      });
      stores.add(store);
      made = { owner, store };
    }
    return { owner, store: made.store };
  };
  ipcMain.handle("reply-sources:get", async (_event, id: unknown) =>
    (await current()).store.get(parseApplicationKey(id)));
  ipcMain.handle("reply-sources:remember", async (_event, id: unknown, source: unknown) => {
    const input = [parseApplicationKey(id), parseReplySource(source)] as const;
    await (await current()).store.remember(...input);
  });
  ipcMain.handle("reply-sources:adopt", async (_event, raw: unknown) => {
    const entries = parseReplyEntries(raw);
    const { owner, store } = await current();
    // What belongs to an application deleted meanwhile is not taken over.
    const there = await Promise.all(entries.map(([id]) => owner.applications.getApplication(id).then(() => true, () => false)));
    await store.adopt(entries.filter((_entry, index) => there[index]));
  });
  return {
    async dropWith(applicationId, rest) {
      const [others, own] = await Promise.all([
        // The application is gone either way; a failure here must not stop the other clean-up.
        rest, current().then(({ store }) => store.remove(applicationId)).catch(() => undefined),
      ]);
      return async () => { await others(); await own?.().catch(() => undefined); };
    },
    async forget(applicationId) { await (await current()).store.remove(applicationId); },
  };
}
