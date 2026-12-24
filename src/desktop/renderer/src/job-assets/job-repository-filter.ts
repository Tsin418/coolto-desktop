import type { DeliveryResumeFile } from
  "../../../../delivery-resume-files/types.js";
import type { JobRepositoryJd, JobRepositoryResume } from
  "../../../../job-assets/repository-types.js";

export type RepositoryView = "jobs" | "resumes";
export type JobFilter = "" | "with_resumes" | "without_resumes" | "applied" | "applied_without_text" |
  "archived" | "conflict";
export type ResumeFilter = "" | "targeted" | "generic" | "archived" |
  "local_only" | "user_original" | "conflict";
/** "priority" is the order to apply in; the list itself orders jobs that way, see `use-repository-navigation`. */
export type RepositorySort = "recent" | "added" | "company" | "title" | "priority";

/** Applied for, and nobody ever added its description: what an imported table of applications leaves. */
export function appliedWithoutText(jd: JobRepositoryJd): boolean {
  return !jd.archived && jd.applications.length > 0 && !jd.rawText.trim();
}

/**
 * How many jobs the list of all jobs keeps in a group of their own, so that they do not bury the jobs
 * still to apply for. With nothing else to show there is nothing to bury, and they stay.
 */
export function tuckedAway(jds: readonly JobRepositoryJd[]): number {
  const count = jds.filter(appliedWithoutText).length;
  return count < jds.filter((jd) => !jd.archived).length ? count : 0;
}

/** Every word of the query has to occur, so "蓝鲸 后端" finds the job of that company. */
export function filterJds(
  jds: readonly JobRepositoryJd[],
  query: string,
  filter: JobFilter,
  sort: RepositorySort = "recent",
): JobRepositoryJd[] {
  // A search always finds every job that is not archived.
  const searching = Boolean(query.trim());
  const tuck = !searching && !filter && tuckedAway(jds) > 0;
  const found = sorted(jds.filter((jd) => {
    if (!matches(query, [jd.title, jd.company, jd.targetRole, jd.location, jd.rawText])) return false;
    // Archived jobs are put away: they only show under their own filter.
    if (jd.archived !== (filter === "archived")) return false;
    if (filter === "with_resumes") return jd.targetedResumeEntryIds.length > 0;
    if (filter === "without_resumes") return jd.targetedResumeEntryIds.length === 0;
    if (filter === "applied") return jd.applicationSummary.total > 0;
    if (filter === "applied_without_text") return searching || appliedWithoutText(jd);
    if (filter === "conflict") return jd.syncStatus === "conflict";
    return !(tuck && appliedWithoutText(jd));
  }), sort, (jd) => ({ title: jd.title, company: jd.company, updatedAt: jd.updatedAt, createdAt: jd.createdAt }));
  // Unless another order was chosen, what can still be applied for comes first.
  if (searching || filter || sort !== "recent") return found;
  return [...found].sort((left, right) => Number(left.applications.length > 0) - Number(right.applications.length > 0));
}

export function filterDeliveryResumeFiles(
  files: readonly DeliveryResumeFile[],
  query: string,
  filter: ResumeFilter,
): DeliveryResumeFile[] {
  if (filter && filter !== "user_original" && filter !== "local_only") return [];
  return files.filter((file) => matches(query, [
    file.title, file.note, file.originalFilename, "原始简历", file.slot,
  ])).sort((left, right) =>
    (left.slot ?? 99) - (right.slot ?? 99) || left.id.localeCompare(right.id));
}

export function filterResumes(
  resumes: readonly JobRepositoryResume[],
  query: string,
  filter: ResumeFilter,
  sort: RepositorySort = "recent",
): JobRepositoryResume[] {
  return sorted(resumes.filter((resume) => {
    if (filter === "user_original") return false;
    const cloud = resume.entry.cloud;
    if (!matches(query, [
      resume.entry.displayTitle, cloud?.targetRole, resume.entry.local?.targetRole,
      resume.primaryJd.title, resume.primaryJd.company,
    ])) return false;
    if ((cloud?.status === "archived") !== (filter === "archived")) return false;
    if (filter === "targeted") return resume.kind === "targeted";
    if (filter === "generic") return resume.kind === "generic";
    if (filter === "local_only") return resume.kind === "local_only";
    if (filter === "conflict") return resume.entry.syncStatus === "conflict";
    return true;
  }), sort, ({ entry, primaryJd }) => {
    const updatedAt = [entry.cloud?.updatedAt, entry.local?.updatedAt].filter(Boolean).sort().at(-1) ?? "";
    return { title: entry.displayTitle, company: primaryJd.company ?? null, updatedAt, createdAt: updatedAt };
  });
}

interface SortKeys { title: string; company: string | null; updatedAt: string; createdAt: string }

function sorted<T>(items: T[], sort: RepositorySort, keysOf: (item: T) => SortKeys): T[] {
  const byText = (left: string, right: string) => left.localeCompare(right, "zh-CN", { numeric: true });
  return items.map((item) => ({ item, keys: keysOf(item) })).sort((left, right) => {
    const [a, b] = [left.keys, right.keys];
    if (sort === "company") {
      // Entries without a company come last.
      return Number(!a.company) - Number(!b.company) || byText(a.company ?? "", b.company ?? "")
        || byText(a.title, b.title);
    }
    if (sort === "title") return byText(a.title, b.title) || byText(a.company ?? "", b.company ?? "");
    return sort === "added"
      ? b.createdAt.localeCompare(a.createdAt) : b.updatedAt.localeCompare(a.updatedAt);
  }).map(({ item }) => item);
}

function matches(query: string, values: ReadonlyArray<string | number | null | undefined>): boolean {
  const text = normalize(values.filter((value) => value !== null && value !== undefined).join(" "));
  return normalize(query).split(/\s+/u).every((word) => text.includes(word));
}

function normalize(value: string): string {
  return value.trim().toLocaleLowerCase();
}
