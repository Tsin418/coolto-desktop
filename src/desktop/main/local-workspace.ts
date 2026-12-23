import { app } from "electron";

import type { CurrentUser } from "../../api/types.js";
import { loadLocalEnv } from "../../config.js";
import { LOCAL_DESKTOP_ORIGIN, createLocalDesktopUser } from "../../local-desktop.js";
import { storageKeyOnDisk } from "./first-storage-key.js";
import { createLocalDesktopIdentityStore } from "./local-desktop-identity-evidence.js";
import type { LocalDesktopIdentity } from "./local-desktop-identity-store.js";
import { createProfileLocalPayloadMerger } from "./profile/profile-local-sync-adapter.js";
import { LocalStoreSession } from "./sync/local-store-session.js";
import { LocalSyncStore } from "./sync/local-sync-store.js";

/** The data on this computer: who it belongs to, and the database that holds it. */
export class LocalWorkspace {
  /** Every local folder is named after this origin and the owner's id, so it must not change. */
  readonly apiBaseUrl = LOCAL_DESKTOP_ORIGIN;
  readonly #stores = new LocalStoreSession((ownerId) =>
    LocalSyncStore.open(LOCAL_DESKTOP_ORIGIN, ownerId, createProfileLocalPayloadMerger));
  #owner: CurrentUser | undefined;
  #opening: Promise<CurrentUser> | undefined;

  public constructor() {
    loadLocalEnv();
  }

  /**
   * Opens the database of the person who uses this computer; repeated calls keep it open. Calls at
   * the same moment share one opening: a second one would close the database under the first.
   */
  public open(): Promise<CurrentUser> {
    this.#opening ??= this.#open().finally(() => { this.#opening = undefined; });
    return this.#opening;
  }

  async #open(): Promise<CurrentUser> {
    if (this.#owner && this.#stores.isOpen) return this.#owner;
    await storageKeyOnDisk();
    const { userId, deviceId } = await this.#identity();
    await this.#stores.open(userId);
    // Set last: a reload must retry a database that did not open, not find an owner without data.
    this.#owner = createLocalDesktopUser(userId, deviceId);
    return this.#owner;
  }

  /** Closes the database and forgets the owner, so the next `open` starts afresh. */
  public close(): void {
    this.#stores.close();
    this.#owner = undefined;
  }

  /** Closes and deletes the database. */
  public destroyStore(): Promise<void> {
    return this.#stores.destroy();
  }

  /** Whose data this computer holds; undefined when the identity is damaged and nothing tells. */
  public async ownerId(): Promise<string | undefined> {
    return this.#owner?.id ?? (await this.#identity().catch(() => undefined))?.userId;
  }

  public requireOwner(): CurrentUser {
    if (!this.#owner) throw new Error("本机工作区尚未就绪，请稍后重试或重新启动 Coolto");
    return this.#owner;
  }

  public requireStore(): LocalSyncStore {
    this.requireOwner();
    return this.#stores.requireStore();
  }

  #identity(): Promise<LocalDesktopIdentity> {
    return createLocalDesktopIdentityStore(app.getPath("userData")).loadOrCreate();
  }
}
