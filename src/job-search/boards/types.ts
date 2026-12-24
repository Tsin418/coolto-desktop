import type { FoundJob, JobReader } from "../types.js";
import type { BoardProvider } from "./board-address.js";

/** What the user looks for. A board that can search its own jobs uses it; the others ignore it. */
export interface BoardQuery { keyword: string; city: string }

export interface BoardPage {
  /** As the board states it; null when it does not. */
  company: string | null;
  jobs: FoundJob[];
  total: number | null;
  /** Not every open job is in `jobs`: a missing one says nothing about it. */
  partial: boolean;
}

export interface JobBoard {
  provider: BoardProvider;
  name: string;
  hosts(key: string): readonly string[];
  pageUrl(key: string): string;
  read(key: string, query: BoardQuery, read: JobReader): Promise<BoardPage>;
  detail?(job: FoundJob, key: string, read: JobReader): Promise<FoundJob>;
}

export function boardSource(provider: BoardProvider, key: string): string {
  return `${provider}/${key}`;
}

/** "acme-labs" → "Acme Labs", for boards that never state the company. */
export function nameFromKey(key: string): string {
  return key.split(/[-_]+/u).filter(Boolean).map((word) => word[0]!.toUpperCase() + word.slice(1)).join(" ");
}
