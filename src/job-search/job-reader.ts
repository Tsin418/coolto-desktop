/**
 * The one way out to public job sources: a few requests at a time, spaced for each site, with an end
 * to the wait and to the size of an answer. Only named hosts are asked, and never a redirect.
 */
import type { JobReader } from "./types.js";

export type JobFetch = (url: string, init: RequestInit) => Promise<Response>;

export interface JobReaderLimits {
  concurrent?: number;
  /** Pause between two requests to one site. */
  spacingMs?: number;
  timeoutMs?: number;
  maxBytes?: number;
}

/**
 * What went wrong, in words for the user; `status` says what the site answered.
 * It has no name of its own: Electron puts the name of an error in front of the words.
 */
export class JobSourceError extends Error {
  public constructor(message: string, public readonly status?: number, options?: ErrorOptions) {
    super(message, options);
  }
}

export class PoliteJobFetcher {
  readonly #concurrent: number;
  readonly #spacingMs: number;
  readonly #timeoutMs: number;
  readonly #maxBytes: number;
  readonly #waiting: Array<() => void> = [];
  readonly #nextAt = new Map<string, number>();
  #active = 0;

  public constructor(private readonly fetcher: JobFetch, limits: JobReaderLimits = {}) {
    this.#concurrent = limits.concurrent ?? 4;
    this.#spacingMs = limits.spacingMs ?? 400;
    this.#timeoutMs = limits.timeoutMs ?? 15_000;
    this.#maxBytes = limits.maxBytes ?? 30_000_000;
  }

  /** A reader for one source: it can ask only the hosts of that source. */
  public reader(hosts: readonly string[], signal?: AbortSignal): JobReader {
    const read = (url: string, accept: string, body?: unknown) => this.#read(url, accept, hosts, signal, body);
    return {
      text: (url) => read(url, "text/html, application/xml;q=0.9, text/plain;q=0.8"),
      json: async (url, options) => {
        const text = await read(url, "application/json", options?.body);
        try { return JSON.parse(text.replace(/^\uFEFF/u, "")) as unknown; } catch (cause) {
          throw new JobSourceError("返回的不是岗位数据，网站可能改版了", undefined, { cause });
        }
      },
    };
  }

  async #read(address: string, accept: string, hosts: readonly string[], signal: AbortSignal | undefined, body?: unknown): Promise<string> {
    const url = new URL(address);
    if (url.protocol !== "https:" || !hosts.includes(url.hostname)) throw new JobSourceError("这个地址不在允许读取的岗位来源里");
    await this.#turn(url.hostname, signal);
    const timeout = AbortSignal.timeout(this.#timeoutMs);
    try {
      const response = await this.fetcher(url.toString(), {
        method: body === undefined ? "GET" : "POST", redirect: "error", credentials: "omit",
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        headers: { Accept: accept, "User-Agent": "Coolto-Desktop/1.0", ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      if (!response.ok) throw new JobSourceError(refusal(response.status), response.status);
      return await this.#body(response);
    } catch (error) {
      if (signal?.aborted) throw signal.reason;
      if (error instanceof JobSourceError) throw error;
      throw new JobSourceError(timeout.aborted ? "太久没有回应，请稍后再试" : "连接不上，请检查网络后重试", undefined, { cause: error });
    } finally {
      this.#active -= 1;
      this.#waiting.shift()?.();
    }
  }

  /** Waits for a free place, then until this site was left alone long enough. */
  async #turn(host: string, signal: AbortSignal | undefined): Promise<void> {
    while (this.#active >= this.#concurrent) await new Promise<void>((resolve) => this.#waiting.push(resolve));
    this.#active += 1;
    const now = Date.now();
    const at = Math.max(now, this.#nextAt.get(host) ?? 0);
    this.#nextAt.set(host, at + this.#spacingMs);
    if (at > now) await new Promise((resolve) => setTimeout(resolve, at - now));
    if (!signal?.aborted) return;
    this.#active -= 1;
    this.#waiting.shift()?.();
    throw signal.reason;
  }

  async #body(response: Response): Promise<string> {
    const reader = response.body?.getReader();
    if (!reader) return "";
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks).toString("utf8");
      total += value.byteLength;
      if (total > this.#maxBytes) {
        void reader.cancel().catch(() => undefined);
        throw new JobSourceError("岗位太多，一次读不完。请在内置浏览器里打开它的招聘页");
      }
      chunks.push(value);
    }
  }
}

export function refusal(status: number): string {
  if (status === 404 || status === 410) return "没有找到公开的招聘页，请核对网址";
  if (status === 429) return "请求太频繁，请过几分钟再试";
  if (status === 401 || status === 403) return "网站没有开放读取，请在内置浏览器里打开";
  return "网站暂时读不了，请稍后再试";
}
