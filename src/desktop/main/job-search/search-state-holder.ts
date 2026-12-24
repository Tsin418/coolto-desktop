import { type SavedSearchState, savedSearchState, type SearchStateStore } from "../../../job-search/search-state.js";

/** What is remembered between two starts, read once and written one change after the other. */
export class SearchStateHolder {
  #state: Promise<SavedSearchState> | undefined;
  #writing: Promise<void> = Promise.resolve();

  public constructor(
    private readonly store: SearchStateStore,
    /** False once this user's data was cleared or closed: nothing may be written any more. */
    private readonly isOpen: () => boolean,
  ) {}

  public load(): Promise<SavedSearchState> {
    this.#state ??= this.store.read().then(savedSearchState);
    this.#state.catch(() => { this.#state = undefined; });
    return this.#state;
  }

  public change(change: (state: SavedSearchState) => SavedSearchState): Promise<void> {
    const next = this.#writing.then(async () => {
      if (!this.isOpen()) return;
      const state = change(await this.load());
      // Reading the file takes a moment in which a clear may have begun.
      if (!this.isOpen()) return;
      await this.store.write(state);
      this.#state = Promise.resolve(state);
    });
    this.#writing = next.catch(() => undefined);
    return next;
  }
}
