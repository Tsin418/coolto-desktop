/**
 * Reads a page that only shows its job in a browser: opens it where nobody sees it, looks until what
 * it shows holds still, and closes it. It never clicks, types or scrolls.
 */
import type { PageSnapshot } from "../../../browser/types.js";
import { PAGE_TOO_LARGE } from "../../../net/fetch-public-https-text.js";
import type { JobPage } from "../../../jd/page/job-page-types.js";
import type { PageLink } from "../../../jd/page/open-page.js";
import { NoJobOnPageError, type JobPageProblem } from "../../../jd/page/page-problem.js";
import { judgeHiddenPage, type Seen } from "./hidden-page-judge.js";
import { isDone } from "./hidden-page-settle.js";

export interface HiddenPageView {
  /** Starts loading and does not wait for it. */
  load(url: string): void;
  read(): Promise<{ snapshot: PageSnapshot; links: PageLink[] }>;
  /** Requests are still under way. */
  busy(): boolean;
  /** `gone`: there is no page to look at (any more), so that waiting for it is in vain. */
  failed(): "connect" | "size" | "gone" | undefined;
  close(): void;
}
export type OpenHiddenPage = (slot: number) => Promise<HiddenPageView>;

export const READ_STOPPED = "已取消读取";
const NO_CONNECTION = "无法连接到这个网站，请检查网络和链接，或直接粘贴正文";

export class HiddenPageReader {
  readonly #free: number[];
  readonly #waiting: Array<(slot: number) => void> = [];
  #stop = new AbortController();
  #disposed = false;

  public constructor(private readonly open: OpenHiddenPage, private readonly limits = { timeoutMs: 20_000, everyMs: 300 }, atOnce = 2) {
    this.#free = Array.from({ length: atOnce }, (_, index) => index + 1);
  }

  public async read(url: string, signal?: AbortSignal): Promise<JobPage> {
    if (this.#disposed) throw new Error(READ_STOPPED);
    const stop = signal ? AbortSignal.any([signal, this.#stop.signal]) : this.#stop.signal;
    const stopped = untilAborted(stop);
    const slot = await this.#slot(stopped.promise);
    let view: HiddenPageView | undefined;
    try {
      stop.throwIfAborted();
      const opening = this.open(slot);
      let left = false;
      // Left while the window was still being made: it is closed as soon as it is there.
      opening.then((made) => { if (left || stop.aborted) made.close(); }, () => undefined);
      view = await Promise.race([within(opening, this.limits.timeoutMs), stopped.promise])
        .catch((error: unknown) => { left = true; throw error === LATE ? noPage(url) : error; });
      stop.addEventListener("abort", view.close, { once: true });
      return await Promise.race([this.#watch(view, url, stop), stopped.promise]);
    } catch (error) {
      if (stop.aborted) throw new Error(READ_STOPPED);
      throw error;
    } finally {
      stopped.forget();
      if (view) { stop.removeEventListener("abort", view.close); view.close(); }
      this.#release(slot);
    }
  }

  /** The user cancelled or closed the window: every page is closed at once. */
  public stopAll(): void {
    this.#stop.abort();
    this.#stop = new AbortController();
  }

  public dispose(): void {
    this.#disposed = true;
    this.stopAll();
  }

  async #watch(view: HiddenPageView, url: string, stop: AbortSignal): Promise<JobPage> {
    const asked = new URL(url);
    const deadline = Date.now() + this.limits.timeoutMs;
    let seen: Seen | undefined;
    let judged = "";
    let last = "";
    let still = 0;
    view.load(url);
    while (Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, this.limits.everyMs));
      stop.throwIfAborted();
      const failed = view.failed();
      if (failed === "size") throw new Error(PAGE_TOO_LARGE);
      if (failed === "connect") throw new Error(NO_CONNECTION);
      if (failed) break;
      // A page that is busy or moving on may not answer; then it is asked again.
      const shown = await within(view.read(), Math.max(0, deadline - Date.now())).catch(() => undefined);
      if (!shown) continue;
      const { url: at, title, text } = shown.snapshot;
      const shows = [at, title, shown.links.length, text].join("\n");
      // On a long page this takes the app a moment, so not again for the same.
      if (!seen || shows !== judged) seen = judgeHiddenPage(asked, shown.snapshot, shown.links);
      judged = shows;
      const now = `${seen.kind}|${at}|${text.length}|${shown.links.length}`;
      still = now === last ? still + 1 : 0;
      last = now;
      if (text && isDone(seen, still, !view.busy())) return answer(url, seen, shown.snapshot);
    }
    return answer(url, seen);
  }

  #slot(stopped: Promise<never>): Promise<number> {
    const free = this.#free.shift();
    if (free !== undefined) return Promise.resolve(free);
    let wake!: (slot: number) => void;
    const turn = new Promise<number>((resolve) => { wake = resolve; this.#waiting.push(resolve); });
    return Promise.race([turn, stopped]).catch((error: unknown) => {
      const at = this.#waiting.indexOf(wake);
      if (at >= 0) this.#waiting.splice(at, 1);
      else void turn.then((slot) => this.#release(slot));
      throw stoppedError(error);
    });
  }

  #release(slot: number): void {
    const next = this.#waiting.shift();
    if (next) next(slot);
    else this.#free.push(slot);
  }
}

function answer(url: string, seen: Seen | undefined, snapshot?: PageSnapshot): JobPage {
  if (seen && seen.kind !== "nothing") return seen.page;
  // What the page did not show keeps the words the user saw before: they can still open it themselves.
  throw noPage(url, seen && seen.problem !== "none" ? seen.problem : "script", snapshot);
}

const noPage = (url: string, problem: JobPageProblem = "script", snapshot?: PageSnapshot): NoJobOnPageError =>
  new NoJobOnPageError(problem, { url, title: snapshot?.title ?? "", text: snapshot?.text ?? "" });

const stoppedError = (cause: unknown): Error => cause instanceof Error ? cause : new Error(READ_STOPPED);

function untilAborted(signal: AbortSignal): { promise: Promise<never>; forget(): void } {
  let listener = (): void => undefined;
  const promise = new Promise<never>((_resolve, reject) => {
    listener = () => reject(new Error(READ_STOPPED));
    if (signal.aborted) listener();
    else signal.addEventListener("abort", listener, { once: true });
  });
  promise.catch(() => undefined);
  return { promise, forget: () => signal.removeEventListener("abort", listener) };
}

const LATE = new Error("late");
async function within<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_resolve, reject) => { timer = setTimeout(() => reject(LATE), ms); });
  work.catch(() => undefined);
  try { return await Promise.race([work, late]); } finally { clearTimeout(timer); }
}
