/** Turns published jobs into saved ones, through the same proposals as a job the user types in. */
import type { JdRecord } from "../../../api/types.js";
import type { JdFormInput } from "../../../jd/library-types.js";
import { splitRequirementLines } from "../../../jd/requirement-lines.js";
import { normalizeJdSourceUrl } from "../../../jd/source.js";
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
      const proposal = await library.proposals.prepareCreate(jobForm(await complete(job)));
      const known = proposal.duplicate && await isSameJob(job, proposal.duplicate, library) ? proposal.duplicate.jdId : undefined;
      if (known) result.existing.push({ id: job.id, jdId: known });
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

/** Large companies open one title in several cities; those are different jobs. */
async function isSameJob(job: FoundJob, duplicate: { jdId: string; reason: string }, library: JobLibrary): Promise<boolean> {
  if (duplicate.reason !== "same_title_company") return true;
  const { items } = await library.listJds({ limit: 500, includeArchived: true });
  const place = items.find(({ id }) => id === duplicate.jdId)?.location?.trim();
  return !place || !job.location || place === job.location;
}

/** Saved jobs by the address they came from. */
export async function savedJobsByUrl(library: JobLibrary): Promise<(url: string) => string | null> {
  const { items } = await library.listJds({ limit: 500, includeArchived: true });
  const byUrl = new Map(items.flatMap(({ id, sourceUrl }) => sourceUrl ? [[address(sourceUrl), id] as const] : []));
  return (url) => byUrl.get(address(url)) ?? null;
}

function address(url: string): string {
  try { return normalizeJdSourceUrl(url) ?? url; } catch { return url; }
}
