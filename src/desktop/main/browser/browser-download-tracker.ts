import type { DownloadItem, Event, Session } from "electron";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";

import type { BrowserDownloadResult } from "../../../browser/agent-control-types.js";
import { BrowserDownloadProjectionStore } from
  "../../../browser/browser-download-projection.js";
import {
  downloadSaveNameParts,
  windowsSaveNameBudget,
} from "../../../browser/browser-download-save-name.js";
import type { BrowserDownloadView } from "../../shared/types.js";
import { BrowserDownloadJournal } from "./browser-download-journal.js";
import { ensureBrowserDownloadRoot } from "./browser-download-root.js";
import { onBrowserSessionChanged, onForgetBrowserDownloads } from "./browser-session.js";

const RECENT_MS = 30_000;

/** Tracks sanitized download outcomes; never exposes or registers an absolute path. */
export class BrowserDownloadTracker {
  #changeQueued = false;
  #disposed = false;
  /** Everything Chromium may still write to, an interrupted download included. */
  readonly #live = new Map<string, DownloadItem>();
  readonly #journal: BrowserDownloadJournal;
  readonly #projection = new BrowserDownloadProjectionStore();
  readonly #records: BrowserDownloadResult[] = [];
  readonly #reservedPaths = new Set<string>();
  readonly #savedPaths = new Map<string, string>();
  readonly #onDownload = (_event: Event, item: DownloadItem): void => {
    const id = randomUUID();
    const savePath = this.#reserveSavePath(item.getFilename());
    const startedAt = new Date().toISOString();
    item.setSavePath(savePath);
    this.#projection.start({
      id,
      filename: item.getFilename(),
      sourceUrl: item.getURL(),
      receivedBytes: item.getReceivedBytes(),
      totalBytes: item.getTotalBytes(),
      startedAt,
    });
    this.#live.set(id, item);
    this.#journal.started({
      id, startedAt, path: savePath, totalBytes: item.getTotalBytes(),
      filename: item.getFilename(), sourceOrigin: this.#originOf(id),
    });
    this.#notify();
    let interrupted = false;
    const onUpdated = (_updatedEvent: Event, state: string): void => {
      this.#journal.writing(id);
      this.#projection.update(
        id,
        state === "interrupted" ? "interrupted" : "progressing",
        item.getReceivedBytes(),
        item.getTotalBytes(),
        new Date().toISOString(),
      );
      // A resumable interruption (dropped connection, path too long) gets no "done"
      // and the app has no resume UI: report it now so waiters do not time out. The
      // name stays reserved until "done", in case Chromium resumes the download.
      if (state === "interrupted" && !interrupted) this.#record(item, "interrupted");
      interrupted = state === "interrupted";
      this.#notify();
    };
    item.on("updated", onUpdated);
    item.once("done", (_doneEvent, state) => {
      item.removeListener("updated", onUpdated);
      this.#live.delete(id);
      // Quitting cancels too, without asking: the next start says that it was not finished.
      if (state !== "cancelled") this.#journal.ended(id);
      this.#reservedPaths.delete(reservationKey(savePath));
      const status = state === "completed"
        ? "completed"
        : state === "cancelled" ? "cancelled" : "interrupted";
      if (status === "completed") this.#savedPaths.set(id, savePath);
      const completedAt = this.#record(item, status);
      this.#projection.update(
        id, status, item.getReceivedBytes(), item.getTotalBytes(), completedAt,
      );
      this.#notify();
    });
  };
  #session: Session;
  #unsubscribeScope: () => void;
  readonly #unsubscribeForget = onForgetBrowserDownloads(() => this.#forgetAll());
  public constructor(
    private readonly getSession: () => Session,
    private readonly downloadRoot: string,
    private readonly changed: () => void = () => undefined,
    journalFile?: string,
  ) {
    this.#journal = new BrowserDownloadJournal(journalFile);
    this.#reportUnfinished();
    if (!ensureBrowserDownloadRoot(downloadRoot)) {
      console.warn("[browser-download] download folder unavailable; downloads may fail");
    }
    this.#session = getSession();
    this.#session.on("will-download", this.#onDownload);
    this.#unsubscribeScope = onBrowserSessionChanged((session) => this.#rebind(session));
  }

  #rebind(session: Session): void {
    if (session === this.#session) return;
    this.#session.removeListener("will-download", this.#onDownload);
    this.#session = session;
    this.#session.on("will-download", this.#onDownload);
  }

  public snapshot(): BrowserDownloadView[] { return this.#projection.snapshot(); }

  /** Host only: where a finished download was saved. */
  public savedPath(id: string): string | null { return this.#savedPaths.get(id) ?? null; }

  /** Stops a running download; Chromium removes what it had written so far. */
  public cancel(id: string): boolean {
    const item = this.#live.get(id);
    if (!item) return false;
    this.#journal.ended(id);
    item.cancel();
    return true;
  }

  public dismiss(id: string): boolean {
    this.cancel(id); // An interrupted one still holds its partial file.
    this.#savedPaths.delete(id);
    const dismissed = this.#projection.dismiss(id);
    if (dismissed) this.#notify();
    return dismissed;
  }

  #forgetAll(): void {
    for (const id of [...this.#live.keys()]) this.cancel(id);
    this.#journal.clear();
    this.#records.length = 0;
    this.#projection.clear();
    this.#savedPaths.clear();
    this.#notify();
  }

  public async waitFor(
    filenamePart: string,
    timeoutMs: number,
    signal?: AbortSignal,
    notBefore = Date.now() - RECENT_MS,
  ): Promise<BrowserDownloadResult> {
    const started = Date.now();
    while (Date.now() - started <= timeoutMs) {
      if (signal?.aborted) throw new Error("浏览器下载等待已取消");
      const found = [...this.#records].reverse().find((record) =>
        Date.parse(record.completedAt) >= notBefore &&
        (!filenamePart || record.filename.includes(filenamePart)),
      );
      if (found) return { ...found };
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`等待浏览器下载超时（${timeoutMs}ms）`);
  }

  public dispose(): void {
    this.#disposed = true;
    this.#session.removeListener("will-download", this.#onDownload);
    this.#unsubscribeScope();
    this.#unsubscribeForget();
    this.#records.length = 0;
    this.#projection.clear();
    this.#reservedPaths.clear();
    this.#savedPaths.clear();
    this.#live.clear();
  }

  /** Downloads the last run did not finish: say so, once. */
  #reportUnfinished(): void {
    for (const entry of this.#journal.takeUnfinished()) {
      this.#projection.start({
        ...entry, sourceUrl: entry.sourceOrigin ?? "", receivedBytes: entry.bytes,
      });
      this.#projection.update(entry.id, entry.complete ? "completed" : "interrupted",
        entry.bytes, entry.totalBytes, entry.startedAt);
      if (entry.complete) this.#savedPaths.set(entry.id, entry.path);
    }
  }

  #originOf(id: string): string | null {
    return this.#projection.snapshot().find((entry) => entry.id === id)?.sourceOrigin ?? null;
  }

  #reserveSavePath(untrustedName: string): string {
    ensureBrowserDownloadRoot(this.downloadRoot);
    const { stem, extension } = downloadSaveNameParts(untrustedName,
      process.platform === "win32" ? windowsSaveNameBudget(this.downloadRoot) : undefined);
    let candidate = join(this.downloadRoot, `${stem}${extension}`);
    for (let suffix = 1; existsSync(candidate) ||
      this.#reservedPaths.has(reservationKey(candidate)); suffix += 1) {
      candidate = join(this.downloadRoot, `${stem} (${suffix})${extension}`);
    }
    this.#reservedPaths.add(reservationKey(candidate));
    return candidate;
  }

  #record(item: DownloadItem, status: BrowserDownloadResult["status"]): string {
    const completedAt = new Date().toISOString();
    this.#records.push({
      filename: item.getFilename().slice(0, 300),
      sourceUrl: item.getURL().slice(0, 4096),
      status,
      receivedBytes: item.getReceivedBytes(),
      totalBytes: item.getTotalBytes(),
      completedAt,
    });
    if (this.#records.length > 20) this.#records.splice(0, this.#records.length - 20);
    return completedAt;
  }

  #notify(): void {
    if (this.#changeQueued || this.#disposed) return;
    this.#changeQueued = true;
    queueMicrotask(() => {
      this.#changeQueued = false;
      if (!this.#disposed) this.changed();
    });
  }
}

// Windows and default macOS volumes ignore case (and macOS Unicode normalization):
// "Report.pdf" and "report.pdf" in flight at once must not share one file.
function reservationKey(path: string): string {
  return path.normalize("NFC").toLowerCase();
}
