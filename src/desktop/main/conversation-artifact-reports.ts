import type { ExperienceReader, JdReader } from "../../api/types.js";
import { matchReportStaleReason } from "../../match/report-freshness.js";
import type { MatchReportEntry } from "../../match/report-store.js";
import type { MatchReportStaleReason } from "../../match/types.js";
import { applyExpiredMatchReports, applyMatchReports } from "./conversation-record-changes.js";
import type { StoredConversation } from "./conversation-record.js";

export interface MatchReportSources {
  jds: Pick<JdReader, "getJd">;
  experiences: ExperienceReader;
}

export interface ExpiredMatchReports {
  conversationId: string;
  reports: MatchReportEntry[];
}

/** Reads one conversation, changes it and writes it back, after earlier changes finished. */
type ChangeConversation = (
  conversationId: string,
  change: (record: StoredConversation) => void,
) => Promise<void>;

/**
 * The match reports saved with conversations. Follows the reports of every conversation used
 * in this session, so a changed JD or experience expires them with or without a running Agent.
 */
export class ConversationMatchReports {
  readonly #current = new Map<string, MatchReportEntry[]>();
  readonly #expired = new Map<string, MatchReportStaleReason>();
  readonly #change: ChangeConversation;
  #sources: MatchReportSources | undefined;

  public constructor(change: ChangeConversation) {
    this.#change = change;
  }

  public connect(sources: MatchReportSources): void {
    this.#sources = sources;
  }

  public async add(conversationId: string, reports: readonly MatchReportEntry[]): Promise<void> {
    // Followed before the write: a change right after the analysis must not slip through.
    this.#follow(conversationId, reports);
    await this.#change(conversationId, (record) => applyMatchReports(record, reports));
  }

  /** Brings the reports of a conversation that is about to be shown up to date. */
  public async refresh(record: StoredConversation): Promise<void> {
    if (!record.matchReports?.length) return;
    this.#follow(record.id, record.matchReports);
    await this.#expireChanged(record.id);
    // Another read may have expired a report after this record was read.
    record.matchReports = record.matchReports.map((entry) => {
      const reason = this.#expired.get(entry.report.id);
      return reason ? asExpired(entry, reason) : entry;
    });
  }

  /** Expires every followed report whose JD or experiences changed; returns each one once. */
  public async expireChanged(): Promise<ExpiredMatchReports[]> {
    const expired: ExpiredMatchReports[] = [];
    for (const conversationId of [...this.#current.keys()]) {
      const reports = await this.#expireChanged(conversationId);
      if (reports.length > 0) expired.push({ conversationId, reports });
    }
    return expired;
  }

  public forget(conversationId?: string): void {
    if (conversationId === undefined) this.#current.clear();
    else this.#current.delete(conversationId);
  }

  async #expireChanged(conversationId: string): Promise<MatchReportEntry[]> {
    const sources = this.#sources;
    if (!sources) return [];
    const expired: MatchReportEntry[] = [];
    for (const entry of this.#current.get(conversationId) ?? []) {
      // A failed read says nothing about the sources; the next check decides.
      const reason = await matchReportStaleReason(entry.report, sources.jds, sources.experiences)
        .catch(() => undefined);
      if (!reason || this.#expired.has(entry.report.id)) continue;
      this.#expired.set(entry.report.id, reason);
      expired.push(asExpired(entry, reason));
    }
    if (expired.length === 0) return [];
    this.#current.set(conversationId, (this.#current.get(conversationId) ?? [])
      .filter(({ report }) => !this.#expired.has(report.id)));
    // A refused write is no reason to show the report as current; it is checked again next time.
    await this.#change(conversationId, (record) => applyExpiredMatchReports(record, expired))
      .catch(() => undefined);
    return expired;
  }

  #follow(conversationId: string, reports: readonly MatchReportEntry[]): void {
    const known = this.#current.get(conversationId) ?? [];
    const skip = new Set([...this.#expired.keys(), ...known.map(({ report }) => report.id)]);
    const added = reports.filter(({ report }) => !report.expired && !skip.has(report.id));
    if (added.length > 0) this.#current.set(conversationId, [...known, ...added]);
  }
}

function asExpired(entry: MatchReportEntry, expiredReason: MatchReportStaleReason): MatchReportEntry {
  return { ...entry, report: { ...entry.report, expired: true, expiredReason } };
}
