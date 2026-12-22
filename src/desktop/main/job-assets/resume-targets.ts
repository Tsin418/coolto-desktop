import type { JdReader } from "../../../api/types.js";
import type { ResumeDraftSummary } from "../../../resume/draft/types.js";
import type { ResumeLibraryEntry } from "../../../resume/library/types.js";
import type { ResumeSyncStore } from "../resume-library/resume-sync-store.js";

type Jobs = Pick<JdReader, "listJds">;

/** Adds the job and company each resume was made for, so equal titles can be told apart. */
export async function withTargetJob(
  entries: readonly ResumeLibraryEntry[],
  jds: Jobs,
): Promise<ResumeLibraryEntry[]> {
  const jobs = await jobsById(jds);
  return entries.map((entry) => {
    const job = jobs.get(entry.cloud?.jdId ?? entry.local?.jdId ?? "");
    return job ? { ...entry, target: { title: job.title, company: job.company } } : entry;
  });
}

/** The local list next to the chat: an archived resume is put away there as well. */
export async function sidebarDrafts(
  drafts: readonly ResumeDraftSummary[],
  sources: { jds: Jobs; resumes: Pick<ResumeSyncStore, "listResumes"> },
): Promise<ResumeDraftSummary[]> {
  const jobs = await jobsById(sources.jds);
  const archived = new Set((await sources.resumes.listResumes())
    .filter((resume) => resume.status === "archived").map((resume) => resume.id));
  return drafts
    .filter((draft) => !draft.cloudResumeId || !archived.has(draft.cloudResumeId))
    .map((draft) => ({ ...draft, jdCompany: jobs.get(draft.jdId ?? "")?.company ?? null }));
}

async function jobsById(jds: Jobs) {
  const { items } = await jds.listJds({ limit: 500, includeArchived: true });
  return new Map(items.map((jd) => [jd.id, jd]));
}
