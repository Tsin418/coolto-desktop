import type { ReplySource } from "../../../reply/reply-source.js";

export type ReplySourceEntry = [applicationId: string, source: ReplySource];

/** Who to answer for an application, kept encrypted by the host. */
export interface ReplySourcesDesktopApi {
  get(applicationId: string): Promise<ReplySource | undefined>;
  remember(applicationId: string, source: ReplySource): Promise<void>;
  /** What an earlier version kept; resolves only once it is written. */
  adopt(entries: ReplySourceEntry[]): Promise<void>;
}
