import type { BoardProvider } from "../../../job-search/boards/board-address.js";
import { followed, MAX_FOLLOWED } from "../../../job-search/followed-companies.js";
import {
  savedSearchState, withSearchSettings, type SavedSearchState, type SearchSettings,
} from "../../../job-search/search-state.js";
import { ElectronSearchStateStore } from "./electron-search-state-store.js";

export interface FollowedCompanyRecord {
  id: string;
  provider: BoardProvider;
  sourceKey: string;
  company: string;
  followedAt: string;
}

/** The job search as a backup keeps it; open jobs of the companies are read again by the next check. */
export class FollowedCompanyRecords {
  readonly #store: ElectronSearchStateStore;

  public constructor(apiBaseUrl: string, ownerId: string) {
    this.#store = new ElectronSearchStateStore(apiBaseUrl, ownerId);
  }

  public async all(): Promise<FollowedCompanyRecord[]> {
    return (await this.#state()).companies
      .map(({ id, provider, sourceKey, company, followedAt }) => ({ id, provider, sourceKey, company, followedAt }));
  }

  public async addAll(records: readonly FollowedCompanyRecord[]): Promise<void> {
    const state = await this.#state();
    const known = new Set(state.companies.map(({ id }) => id));
    const added = records.filter(({ id }) => !known.has(id)).map((record) => followed(record, record.followedAt));
    await this.#store.write({ ...state, companies: [...state.companies, ...added].slice(0, MAX_FOLLOWED) });
  }

  public async settings(): Promise<SearchSettings> {
    const { lastQuery, companyFilter, watch, dismissed, viewed } = await this.#state();
    return { lastQuery, companyFilter, watch, dismissed, viewed };
  }

  public async addSettings(kept: SearchSettings): Promise<void> {
    await this.#store.write(withSearchSettings(await this.#state(), kept));
  }

  /** Fails while the file does not open: a backup must not take that for "follows no company". */
  async #state(): Promise<SavedSearchState> {
    const value = await this.#store.read();
    if (this.#store.unreadable) throw new Error("关注的公司读不出来");
    return savedSearchState(value);
  }
}
