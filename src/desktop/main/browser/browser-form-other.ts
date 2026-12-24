/** Telling the form of another job from the next page of this one. */

const ID_PARAM = /^(?:job|jobid|job_id|jobpostid|jobadid|jd|jdid|position|positionid|position_id|posid|postid|post_id|requirementid|reqid|requisitionid|vacancyid|gh_jid)$/iu;
const ID_PARENT = /^(?:jobs?|positions?|vacanc(?:y|ies)|requisitions?|postings?|post)$/iu;

/** The numbers by which an address names one job; also behind the "#" of pages that route there. */
export function jobIdsOf(url: string): Map<string, string> {
  const ids = new Map<string, string>();
  let address: URL;
  try { address = new URL(url); } catch { return ids; }
  const routed = address.hash.startsWith("#/") ? new URL(address.hash.slice(1), address.origin) : undefined;
  for (const { pathname, searchParams } of routed ? [address, routed] : [address]) {
    for (const [key, value] of searchParams) if (ID_PARAM.test(key) && value) ids.set(key.toLowerCase().replaceAll("_", ""), value);
    const parts = pathname.split("/").filter(Boolean);
    parts.forEach((part, index) => {
      const next = parts[index + 1];
      if (ID_PARENT.test(part) && next && /\d/u.test(next)) ids.set("path", next);
    });
  }
  return ids;
}

/** Whether two addresses name different jobs. Without a name for a job on both there is nothing to tell. */
export function namesAnotherJob(before: string, now: string): boolean {
  const known = jobIdsOf(before);
  return [...jobIdsOf(now)].some(([key, value]) => known.has(key) && known.get(key) !== value);
}

/** Asks for most of what the first page of the form asked: a form that starts over. */
export function startsOver(first: readonly string[], now: readonly string[]): boolean {
  const names = new Set(now);
  return first.length > 1 && first.filter((name) => names.has(name)).length * 3 >= first.length * 2;
}
