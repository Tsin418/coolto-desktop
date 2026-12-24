/** Reads the jobs of one company from its own recruiting system. */
import { boardAddress, boardInPage, isSourceKey, type BoardAddress, type BoardProvider } from "./boards/board-address.js";
import { JOB_BOARDS, type BoardPage, type BoardQuery } from "./boards/index.js";
import { KNOWN_COMPANIES } from "./company-list.js";
import { JobSourceError, refusal, type PoliteJobFetcher } from "./job-reader.js";
import { JOB_GONE } from "./job-text.js";
import type { FoundJob, JobReader } from "./types.js";

/** Reads a page of any public address, with every hop checked; see src/net. */
export type PublicPageReader = (url: string) => Promise<{ url: URL; body: string; cut: boolean }>;

const FRESH_MS = 10 * 60_000;
const MAX_KEPT = 6;

export const UNKNOWN_BOARD =
  "认不出这个招聘页用的系统。可以在内置浏览器里打开它，看到合适的岗位点「收下岗位」";

export class CompanyBoards {
  /** Boards are large, so only the last few stay in memory. */
  readonly #kept = new Map<string, { at: number; page: Promise<BoardPage> }>();

  public constructor(
    private readonly fetcher: PoliteJobFetcher,
    private readonly readPage: PublicPageReader,
    private readonly now: () => number = Date.now,
  ) {}

  /** The system behind an address: named by it, or linked from the company's own careers page. */
  public async locate(address: string): Promise<BoardAddress> {
    const direct = boardAddress(address);
    if (direct) return direct;
    const text = address.trim();
    if (!text) throw new Error("请填写公司招聘页的网址");
    // Typing the name is the first thing many people try.
    const known = KNOWN_COMPANIES.find(({ name }) => namesOf(name).includes(text.toLowerCase()));
    if (known) return { provider: known.provider, sourceKey: known.sourceKey };
    if (!/^[^\s.]+(?:\.[^\s.]+)+/u.test(text)) throw new Error("请粘贴招聘页的网址，只写公司名找不到");
    const page = await this.readPage(/^https?:\/\//iu.test(text) ? text.replace(/^http:/iu, "https:") : `https://${text}`)
      .catch((cause: unknown) => { throw careersPageProblem(cause); });
    const found = boardAddress(page.url.toString()) ?? boardInPage(page.body);
    if (found) return found;
    const host = page.url.hostname.toLowerCase();
    // Teamtailor serves its boards under the company's own domain.
    if (/teamtailor/iu.test(page.body) && isSourceKey("teamtailor", host)) return { provider: "teamtailor", sourceKey: host };
    throw new Error(UNKNOWN_BOARD);
  }

  public read(provider: BoardProvider, sourceKey: string, query: BoardQuery): Promise<BoardPage> {
    if (!isSourceKey(provider, sourceKey)) return Promise.reject(new Error("这个招聘页的地址无效，请重新添加"));
    const whole = JSON.stringify([provider, sourceKey]);
    const key = JSON.stringify([provider, sourceKey, query.keyword.trim(), query.city.trim()]);
    for (const name of [whole, key]) {
      const kept = this.#kept.get(name);
      if (kept && this.now() - kept.at < FRESH_MS) return kept.page;
    }
    const page = JOB_BOARDS[provider].read(sourceKey, query, this.#reader(provider, sourceKey));
    const at = this.now();
    this.#keep(key, at, page);
    page.then(({ partial }) => {
      if (partial || this.#kept.get(key)?.page !== page) return;
      // Everything the company has: it answers other words too.
      this.#kept.delete(key);
      this.#keep(whole, at, page);
    }, () => { if (this.#kept.get(key)?.page === page) this.#kept.delete(key); });
    return page;
  }

  #keep(key: string, at: number, page: Promise<BoardPage>): void {
    this.#kept.delete(key);
    this.#kept.set(key, { at, page });
    if (this.#kept.size > MAX_KEPT) this.#kept.delete(this.#kept.keys().next().value!);
  }

  /** The whole text of one job, for lists that carry only a part of it. */
  public async detail(job: FoundJob, provider: BoardProvider, sourceKey: string, query: BoardQuery): Promise<FoundJob> {
    const board = JOB_BOARDS[provider];
    if (board.detail) return board.detail(job, sourceKey, this.#reader(provider, sourceKey));
    const { jobs } = await this.read(provider, sourceKey, query);
    const found = jobs.find(({ id }) => id === job.id);
    if (!found) throw new Error(JOB_GONE);
    return found;
  }

  #reader(provider: BoardProvider, sourceKey: string): JobReader {
    if (provider === "teamtailor" && !sourceKey.endsWith(".teamtailor.com")) return this.#ownDomain();
    return this.fetcher.reader(JOB_BOARDS[provider].hosts(sourceKey));
  }

  /** A company's own domain can be any host, so it takes the way that refuses private networks. */
  #ownDomain(): JobReader {
    const text = async (url: string) => {
      const page = await this.readPage(url);
      if (page.cut) throw new JobSourceError("岗位太多，一次读不完。请在内置浏览器里打开它的招聘页");
      return page.body;
    };
    return { text, json: async (url) => {
      try { return JSON.parse(await text(url)) as unknown; } catch (cause) {
        throw cause instanceof SyntaxError ? new JobSourceError("返回的不是岗位数据，网站可能改版了", undefined, { cause }) : cause;
      }
    } };
  }
}

/** "博世 Bosch" is known by all of it and by either half. */
function namesOf(name: string): string[] {
  return [name, ...name.match(/\p{Script=Han}+|[^\p{Script=Han}]+/gu) ?? []].map((part) => part.trim().toLowerCase());
}

/** The reader words its refusals for the page of one job, whose text can be pasted instead. */
function careersPageProblem(cause: unknown): unknown {
  const message = cause instanceof Error ? cause.message : "";
  if (!message.includes("粘贴正文")) return cause;
  const status = Number(/状态码 (\d{3})/u.exec(message)?.[1]);
  return new JobSourceError(status ? refusal(status) : /太久/u.test(message) ? "太久没有回应，请稍后再试"
    : /无法连接/u.test(message) ? "连接不上，请检查网络后重试" : "没有找到公开的招聘页，请核对网址", status || undefined, { cause });
}
