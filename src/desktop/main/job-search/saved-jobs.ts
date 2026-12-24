/** Turns published jobs into saved ones, through the same proposals as a job the user types in. */
import type { JdRecord } from "../../../api/types.js";
import { everyItem } from "../../../inbox-signals/saved-applications.js";
import { findDuplicateJd } from "../../../jd/duplicates.js";
import type { JdFormInput, JdWriteProposal } from "../../../jd/library-types.js";
import { splitRequirementLines } from "../../../jd/requirement-lines.js";
import { normalizeJdSourceUrl } from "../../../jd/source.js";
import { placeMatch } from "../../../job-search/cities.js";
import type { FoundJob } from "../../../job-search/types.js";
import type { SaveFoundJobsResult } from "../../shared/types.js";
import type { JdProposalService } from "../jd-library/jd-proposal-service.js";

export interface JobLibrary {
  proposals: Pick<JdProposalService, "prepareCreate" | "prepareUpdate" | "execute">;
  listJds(input: { limit: number; includeArchived: boolean; cursor?: string }): Promise<{ items: JdRecord[]; nextCursor?: string | null }>;
}

export async function saveFoundJobs(
  jobs: readonly FoundJob[], library: JobLibrary, complete: (job: FoundJob) => Promise<FoundJob>, explain: (error: unknown) => string,
): Promise<SaveFoundJobsResult> {
  const result: SaveFoundJobsResult = { saved: [], existing: [], failed: [] };
  for (const job of jobs) {
    try {
      const items = await savedJds(library);
      const known = savedFrom(job.url, items);
      if (known && !lacksText(known, items)) { result.existing.push({ id: job.id, jdId: known }); continue; }
      const form = jobForm(await complete(job));
      const proposal = await library.proposals.prepareCreate(form, "search");
      const same = known ?? (proposal.duplicate && isSameJob(job, proposal.duplicate, items) ? proposal.duplicate.jdId : undefined);
      const recorded = same && lacksText(same, items);
      if (same && !recorded) { result.existing.push({ id: job.id, jdId: same }); continue; }
      const ready = recorded ? await library.proposals.prepareUpdate(recorded.id, completed(recorded, form)) : proposal;
      result.saved.push({ id: job.id, jdId: (await library.proposals.execute(ready.id)).jdId });
    } catch (error) {
      result.failed.push({ id: job.id, title: job.title, message: explain(error) });
    }
  }
  return result;
}

export function jobForm(job: FoundJob): JdFormInput {
  const { required, preferred } = splitRequirementLines(job.text);
  const facts = [job.pay ? `薪资：${job.pay}` : "", job.notice ?? ""].filter(Boolean).join("\n");
  return {
    title: job.title, company: job.company || null, location: job.location || null, sourceUrl: job.url,
    rawText: [job.text, facts].filter(Boolean).join("\n\n"), required, preferred,
  };
}

/** A job recorded from an application or a notice, whose description nobody has added yet. */
function lacksText(jdId: string, items: readonly JdRecord[]): JdRecord | undefined {
  return items.find(({ id, rawText }) => id === jdId && !rawText.trim());
}

/** What the user wrote down stays; the posting fills the rest. */
function completed({ title, company, location, sourceUrl }: JdRecord, form: JdFormInput): JdFormInput {
  return {
    ...form, title, company: company || form.company, location: location || form.location, sourceUrl: sourceUrl || form.sourceUrl,
  };
}

/** The saved job with this very address, whatever else the two have in common with others. */
function savedFrom(url: string, items: readonly JdRecord[]): string | undefined {
  return findDuplicateJd({ title: "", company: null, rawText: "", sourceUrl: url }, items)?.jdId;
}

/**
 * Large companies open one title, often with one text, in several cities or teams. Each opening has
 * an address of its own on their site, and applying to the wrong one would be worse than a double.
 */
function isSameJob(job: FoundJob, duplicate: NonNullable<JdWriteProposal["duplicate"]>, items: readonly JdRecord[]): boolean {
  const saved = items.find(({ id }) => id === duplicate.jdId);
  if (!saved || duplicate.reason === "same_url") return true;
  if (saved.sourceUrl && hostOf(saved.sourceUrl) === hostOf(job.url)) return false;
  return !saved.location || !job.location || placeMatch(saved.location, job.location) !== "none";
}

export interface SavedMarks {
  /** The saved job with a description that this found job is. */
  jdIdOf(job: Pick<FoundJob, "id" | "url">): string | null;
  /** True when an application is recorded for it, whether or not its description was ever added. */
  appliedTo(job: Pick<FoundJob, "id" | "url">): boolean;
}

/** Saved jobs by the address they came from; `others` are addresses that turned out to be the same job. */
export async function savedMarks(
  library: JobLibrary, applied: ReadonlySet<string>, others: ReadonlyMap<string, string>,
): Promise<SavedMarks> {
  const items = await savedJds(library);
  const ids = new Set(items.map(({ id }) => id));
  const withText = new Map<string, string>();
  const appliedAt = new Set<string>();
  for (const { id, sourceUrl, rawText } of items) {
    if (!sourceUrl) continue;
    if (rawText.trim()) withText.set(address(sourceUrl), id);
    if (applied.has(id)) appliedAt.add(address(sourceUrl));
  }
  return {
    jdIdOf: ({ id, url }) => {
      const other = others.get(id);
      return withText.get(address(url)) ?? (other && ids.has(other) ? other : null);
    },
    appliedTo: ({ id, url }) => appliedAt.has(address(url)) || applied.has(others.get(id) ?? ""),
  };
}

/** All of them: after an import of a long table the older ones are far down the list. */
function savedJds(library: JobLibrary): Promise<JdRecord[]> {
  return everyItem((page) => library.listJds({ ...page, includeArchived: true }));
}

function address(url: string): string {
  try { return normalizeJdSourceUrl(url) ?? url; } catch { return url; }
}

function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./u, ""); } catch { return url; }
}
