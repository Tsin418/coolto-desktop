export interface LocalStoreHandle {
  close(): void;
  removeLocalDirectory(): Promise<void>;
}

/** The one open database: opened for its owner, closed, and deleted when the user clears the data. */
export class LocalStoreSession<Store extends LocalStoreHandle> {
  #store: Store | undefined;
  #pendingRemoval: (() => Promise<void>) | undefined;
  #opening: Promise<void> | undefined;

  public constructor(private readonly openStore: (ownerId: string) => Promise<Store>) {}

  public open(ownerId: string): Promise<void> {
    // One at a time: an overlapping open would close() before the earlier store exists and
    // leave that store open. #opening always settles after the latest open.
    const opening = (this.#opening ?? Promise.resolve()).then(() => this.#open(ownerId));
    const settled = opening.then(() => undefined, () => undefined);
    this.#opening = settled;
    void settled.then(() => { if (this.#opening === settled) this.#opening = undefined; });
    return opening;
  }

  async #open(ownerId: string): Promise<void> {
    this.close();
    await this.#removePending();
    this.#store = await this.openStore(ownerId);
  }

  public requireStore(): Store {
    if (!this.#store) throw new Error("本机数据还没有打开");
    return this.#store;
  }

  public get isOpen(): boolean {
    return this.#store !== undefined;
  }

  public close(): void {
    this.#store?.close();
    this.#store = undefined;
  }

  /** Closes the database first: Windows refuses to delete a file that is open. */
  public async destroy(): Promise<void> {
    // A store still opening would otherwise open after this clear and keep its database
    // open, which Windows then refuses to delete while the key file beside it goes.
    // Loop: an open requested while waiting must finish, and be torn down, too.
    while (this.#opening) await this.#opening;
    const store = this.#store;
    if (store) this.#pendingRemoval = () => store.removeLocalDirectory();
    this.close();
    await this.#removePending();
  }

  /** Kept until it succeeds, so a clear that met a locked file can be repeated. */
  async #removePending(): Promise<void> {
    await this.#pendingRemoval?.();
    this.#pendingRemoval = undefined;
  }
}
