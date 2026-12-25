/** Follows companies: reads their careers pages again and keeps what is new there. */
import type { CompanyBoards } from "../../../job-search/board-reader.js";
import type { BoardPage } from "../../../job-search/boards/index.js";
import type { BoardAddress } from "../../../job-search/boards/board-address.js";
import { nameFromKey } from "../../../job-search/boards/types.js";
import { KNOWN_COMPANIES } from "../../../job-search/company-list.js";
import { type CompanyFilter, type FollowedCompany, followed, MAX_FOLLOWED, withReading } from "../../../job-search/followed-companies.js";
import { failureText } from "../../../job-search/search.js";
import type { SearchStateHolder } from "./search-state-holder.js";

/** One failed check is repeated by the next one, not at once. */
const CHECK_EVERY_MS = 6 * 60 * 60_000;

export class FollowedCompanyChecks {
  #running = 0;
  /** Never read, such as after a restored backup, and tried once since the app opened. */
  readonly #tried = new Set<string>();

  public constructor(private readonly deps: {
    state: SearchStateHolder;
    boards: CompanyBoards;
    isOpen(): boolean;
    /** The list changed and can be shown again. */
    changed(): Promise<unknown>;
    now(): Date;
  }) {}

  public get checking(): boolean { return this.#running > 0; }

  public async follow(address: string): Promise<void> {
    const { state, boards } = this.deps;
    const board = await boards.locate(address);
    const id = `${board.provider}/${board.sourceKey}`;
    const { companies, companyFilter } = await state.load();
    if (companies.some((company) => company.id === id)) throw new Error("这家公司已经在关注列表里");
    if (companies.length >= MAX_FOLLOWED) throw new Error("最多关注 30 家公司，请先取消一些");
    // Read before it is added: an address that cannot be read is no company to follow.
    const page = await boards.read(board.provider, board.sourceKey, companyFilter)
      .catch((cause: unknown) => { throw new Error(failureText(cause), { cause }); });
    const now = this.deps.now();
    const company = followed({ id, ...board, company: companyName(board, page.company) }, now.toISOString());
    await state.change((current) => current.companies.some((known) => known.id === id)
      ? current : { ...current, companies: [...current.companies, withReading(company, page, companyFilter, now)] });
  }

  public unfollow(companyId: string): Promise<void> {
    return this.deps.state.change((state) => ({ ...state, companies: state.companies.filter(({ id }) => id !== companyId) }));
  }

  /** Reads the boards one after another; the list shows each as soon as it is known. */
  public async check(companyId?: string): Promise<void> {
    const { companies } = await this.deps.state.load();
    await this.#read(companies.filter((company) => !companyId || company.id === companyId));
  }

  /** Reads those that were never read, so that the list does not look like "no job fits". */
  public checkNeverRead(companies: readonly FollowedCompany[]): Promise<void> | undefined {
    const never = companies.filter(({ id, checkedAt, problem }) => !checkedAt && !problem && !this.#tried.has(id));
    if (!never.length) return undefined;
    for (const { id } of never) this.#tried.add(id);
    return this.#read(never);
  }

  /** What a search read of a followed company counts as a check of it, when it answers "only show". */
  public async record(companyId: string, page: BoardPage, asked: CompanyFilter, at: number): Promise<boolean> {
    let recorded = false;
    await this.deps.state.change((state) => ({
      ...state, companies: state.companies.map((current) => {
        if (current.id !== companyId || (current.checkedAt && Date.parse(current.checkedAt) >= at) || !answers(page, asked, state.companyFilter)) return current;
        recorded = true;
        return withReading({ ...current, company: companyName(current, page.company) }, page, state.companyFilter, new Date(at));
      }),
    }));
    return recorded;
  }

  /** A search could not read it. One that was never read says why instead of "not checked yet". */
  public failed(companyId: string, error: unknown): Promise<void> {
    return this.deps.state.change((state) => ({
      ...state, companies: state.companies.map((current) => current.id === companyId && !current.checkedAt
        ? { ...current, problem: failureText(error) } : current),
    }));
  }

  async #read(companies: readonly FollowedCompany[]): Promise<void> {
    this.#running += 1;
    try {
      for (const { id } of companies) {
        const { companies: now, companyFilter } = await this.deps.state.load();
        const company = now.find((current) => current.id === id);
        if (!company || !this.deps.isOpen()) continue;
        const read = await this.#reading(company, companyFilter);
        // Reading takes a while. What the user changed in the meantime, such as "seen", stays.
        await this.deps.state.change((state) => ({
          ...state, companies: state.companies.map((current) => current.id === id ? read(current, state.companyFilter) : current),
        }));
        await this.deps.changed();
      }
    } finally { this.#running -= 1; }
  }

  /** The regular check: only companies that were not read lately, and only while it is switched on. */
  public async checkDue(): Promise<boolean> {
    const { watch, companies } = await this.deps.state.load();
    if (!watch || this.checking) return false;
    const due = companies.filter(({ checkedAt }) => !checkedAt || this.deps.now().getTime() - Date.parse(checkedAt) >= CHECK_EVERY_MS);
    for (const { id } of due) await this.check(id);
    return due.length > 0;
  }

  public async setFilter(filter: CompanyFilter): Promise<void> {
    await this.deps.state.change((state) => ({ ...state, companyFilter: filter }));
    await this.check();
  }

  public seen(companyId: string): Promise<void> {
    return this.deps.state.change((state) => ({
      ...state, companies: state.companies.map((company) => company.id === companyId ? { ...company, newIds: [] } : company),
    }));
  }

  async #reading(
    { provider, sourceKey }: FollowedCompany, asked: CompanyFilter,
  ): Promise<(company: FollowedCompany, filter: CompanyFilter) => FollowedCompany> {
    try {
      const page = await this.deps.boards.read(provider, sourceKey, asked);
      return (company, filter) => {
        return answers(page, asked, filter) ? withReading({ ...company, company: companyName(company, page.company) }, page, filter, this.deps.now()) : company;
      };
    } catch (error) {
      return (company) => ({ ...company, problem: failureText(error) });
    }
  }
}

/** A board that searched answers only the words it was asked. */
function answers(page: BoardPage, asked: CompanyFilter, filter: CompanyFilter): boolean {
  return !page.partial || (filter.keyword === asked.keyword && filter.city === asked.city);
}

/** The name a person knows: ours, then what the board states, then the one in its address. */
export function companyName({ provider, sourceKey }: BoardAddress, stated: string | null = null): string {
  const known = KNOWN_COMPANIES.find((company) => company.provider === provider && company.sourceKey === sourceKey);
  const key = provider === "teamtailor" ? sourceKey.split(".").find((part) => !["www", "career", "careers", "jobs"].includes(part))!
    : provider === "moka" ? sourceKey.split("/")[1]! : sourceKey.split("/")[0]!;
  return known?.name ?? stated ?? nameFromKey(key);
}
