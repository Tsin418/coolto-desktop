/** Turns published jobs into saved ones, through the same proposals as a job the user types in. */
import type { JdRecord } from "../../../api/types.js";
import { findDuplicateJd } from "../../../jd/duplicates.js";
import type { JdFormInput, JdWriteProposal } from "../../../jd/library-types.js";
import { splitRequirementLines } from "../../../jd/requirement-lines.js";
import { normalizeJdSourceUrl } from "../../../jd/source.js";
import { placeMatch } from "../../../job-search/cities.js";
import type { FoundJob } from "../../../job-search/types.js";
import type { SaveFoundJobsResult } from "../../shared/types.js";
import type { JdProposalService } from "../jd-library/jd-proposal-service.js";

export interface JobLibrary {
  proposals: Pick<JdProposalService, "prepareCreate" | "execute">;
  listJds(input: { limit: number; includeArchived: boolean }): Promise<{ items: JdRecord[] }>;
}

export async function saveFoundJobs(
  jobs: readonly FoundJob[], library: JobLibrary, complete: (job: FoundJob) => Promise<FoundJob>, explain: (error: unknown) => string,
): Promise<SaveFoundJobsResult> {
  const result: SaveFoundJobsResult = { saved: [], existing: [], failed: [] };
  for (const job of jobs) {
    try {
      const items = await savedJds(library);
      const known = savedFrom(job.url, items);
      if (known) { result.existing.push({ id: job.id, jdId: known }); continue; }
      const proposal = await library.proposals.prepareCreate(jobForm(await complete(job)));
      const same = proposal.duplicate && isSameJob(job, proposal.duplicate, items);
      if (same) result.existing.push({ id: job.id, jdId: proposal.duplicate!.jdId });
      else result.saved.push({ id: job.id, jdId: (await library.proposals.execute(proposal.id)).jdId });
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

/** Saved jobs by the address they came from; `others` are addresses that turned out to be the same job. */
export async function savedJobsByUrl(library: JobLibrary, others: ReadonlyMap<string, string>): Promise<(job: Pick<FoundJob, "id" | "url">) => string | null> {
  const items = await savedJds(library);
  const ids = new Set(items.map(({ id }) => id));
  const byUrl = new Map(items.flatMap(({ id, sourceUrl }) => sourceUrl ? [[address(sourceUrl), id] as const] : []));
  return ({ id, url }) => {
    const other = others.get(id);
    return byUrl.get(address(url)) ?? (other && ids.has(other) ? other : null);
  };
}

async function savedJds(library: JobLibrary): Promise<JdRecord[]> {
  return (await library.listJds({ limit: 500, includeArchived: true })).items;
}

function address(url: string): string {
  try { return normalizeJdSourceUrl(url) ?? url; } catch { return url; }
}

function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./u, ""); } catch { return url; }
}
