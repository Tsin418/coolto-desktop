import { readFileSync, rmSync, statSync, writeFileSync } from "node:fs";

/** What the next start has to know about a download that was still running. */
export interface UnfinishedDownload {
  id: string;
  filename: string;
  sourceOrigin: string | null;
  startedAt: string;
  totalBytes: number;
  path: string;
  /** Which file on disk is ours; the name alone may belong to another file by now. */
  fileId?: string;
}

/**
 * A download is written under its final name. When the app ends under it (a power cut, the
 * Task Manager), half a PDF would lie there looking complete, and nothing would say so.
 * This note exists only while a download runs. Writing it is best effort: a download must
 * never fail because of it.
 */
export class BrowserDownloadJournal {
  readonly #entries = new Map<string, UnfinishedDownload>();

  public constructor(private readonly file: string | undefined) {}

  public started(entry: UnfinishedDownload): void {
    this.#entries.set(entry.id, entry);
    this.#write();
  }

  /** Call on progress: the file exists only once the first bytes are written. */
  public writing(id: string): void {
    const entry = this.#entries.get(id);
    if (!entry || entry.fileId) return;
    const fileId = fileIdOf(entry.path);
    if (!fileId) return;
    entry.fileId = fileId;
    this.#write();
  }

  public ended(id: string): void {
    if (this.#entries.delete(id)) this.#write();
  }

  public clear(): void {
    this.#entries.clear();
    this.#write();
  }

  /** Reads and drops the note of the last run, and removes the partial files it names. */
  public takeUnfinished(): Array<UnfinishedDownload & { complete: boolean; bytes: number }> {
    const entries = this.#read();
    if (this.file) removeQuietly(this.file);
    return entries.map((entry) => {
      const ours = entry.fileId !== undefined && fileIdOf(entry.path) === entry.fileId;
      const bytes = ours ? sizeOf(entry.path) : 0;
      const complete = ours && entry.totalBytes > 0 && bytes === entry.totalBytes;
      if (ours && !complete) removeQuietly(entry.path);
      // Without the file nobody knows how far it was; a size of 0 shows no percentage.
      return { ...entry, bytes, complete, totalBytes: ours ? entry.totalBytes : 0 };
    });
  }

  #read(): UnfinishedDownload[] {
    if (!this.file) return [];
    try {
      const value: unknown = JSON.parse(readFileSync(this.file, "utf8"));
      return Array.isArray(value) ? value.filter(isEntry) : [];
    } catch {
      return [];
    }
  }

  #write(): void {
    if (!this.file) return;
    try {
      if (this.#entries.size === 0) rmSync(this.file, { force: true });
      else writeFileSync(this.file, JSON.stringify([...this.#entries.values()]), "utf8");
    } catch {
      // The download itself goes on.
    }
  }
}

function fileIdOf(path: string): string | undefined {
  try {
    const stat = statSync(path, { bigint: true });
    return stat.isFile() ? `${stat.dev}:${stat.ino}:${stat.birthtimeNs}` : undefined;
  } catch {
    return undefined;
  }
}

function sizeOf(path: string): number {
  try { return statSync(path).size; } catch { return 0; }
}

function removeQuietly(path: string): void {
  try { rmSync(path, { force: true }); } catch { /* Locked: it stays. */ }
}

function isEntry(value: unknown): value is UnfinishedDownload {
  if (!value || typeof value !== "object") return false;
  const entry = value as Record<string, unknown>;
  return typeof entry.id === "string" && typeof entry.filename === "string" &&
    typeof entry.path === "string" && typeof entry.startedAt === "string" &&
    Number.isFinite(Date.parse(entry.startedAt)) && typeof entry.totalBytes === "number" &&
    (entry.sourceOrigin === null || typeof entry.sourceOrigin === "string") &&
    (entry.fileId === undefined || typeof entry.fileId === "string");
}
