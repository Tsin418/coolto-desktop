import type { JdRecord } from "../../../api/types.js";
import { jobUrlKey } from "../../../jd/duplicates.js";
import { HOME_MARKER } from "./browser-home-page.js";

/** Numbers and ids long enough to name one posting, on its own page as on the page of its form. */
const POSTING_ID = /\d{6,}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/giu;
const JOB_PARAMETER = /job|jid|jk|post|position|vacanc|req|^id$/iu;
const LIST_PARAMETER = /^(?:q|query|keywords?|key|wd|search\w*)$/iu;
const LIST_PAGE = /(?:^|\/)(?:search|sou|(?:all[-_]?)?(?:jobs?|positions?|openings|vacancies|careers?)(?:[-_]search)?|zhaopin)(?:\.\w+)?$/iu;

/**
 * The saved job behind the open form: one of the pages the user came from, the latest first. Nothing
 * when the user has looked at a list or at another job since, as that one may be the job applied for.
 */
export function jobOfTrail(trail: readonly string[], saved: readonly JdRecord[]): JdRecord | undefined {
  const byAddress = new Map<string, JdRecord>();
  const byId = new Map<string, JdRecord>();
  for (const jd of [...saved].reverse()) {
    const page = placeOf(jd.sourceUrl ?? "");
    if (!page) continue;
    byAddress.set(jobUrlKey(jd.sourceUrl), jd);
    if (page.id) byId.set(page.id, jd);
  }
  const since: Place[] = [];
  for (const url of trail) {
    if (url.includes(HOME_MARKER)) return undefined;
    const page = placeOf(url);
    if (!page) continue;
    const job = byAddress.get(jobUrlKey(url)) ?? page.ids.map((id) => byId.get(id)).find(Boolean);
    if (job) {
      const own = placeOf(job.sourceUrl ?? "");
      // The open page is the form or the thanks for it, whatever its address looks like.
      return since.some((later, index) => (index > 0 && later.list) || isAnotherJob(own?.host === later.host ? own : page, later)) ? undefined : job;
    }
    since.push(page);
  }
  return undefined;
}

interface Place { host: string; route: string; ids: string[]; id: string | undefined; parameterId: string | undefined; list: boolean }

function placeOf(address: string): Place | undefined {
  let url: URL;
  try { url = new URL(address); } catch { return undefined; }
  if (!/^https?:$/u.test(url.protocol)) return undefined;
  const hash = /^#!?(\/[^?]*)/u.exec(url.hash)?.[1] ?? "";
  const route = `${url.pathname.replace(/\/+$/u, "")}${hash && `#${hash.replace(/\/+$/u, "")}`}`;
  const query = [...url.searchParams, ...new URLSearchParams(url.hash.split("?")[1] ?? "")];
  const parameterId = query.filter(([key]) => JOB_PARAMETER.test(key)).flatMap(([, value]) => value.match(POSTING_ID) ?? [])[0]?.toLowerCase();
  const ids = (address.match(POSTING_ID) ?? []).map((id) => id.toLowerCase());
  return {
    host: url.hostname.replace(/^www\./u, ""), route, ids, parameterId,
    // The last part with a number names the job; a number before it is the company.
    id: parameterId ?? (hash || url.pathname).split("/").findLast((part) => /\d/u.test(part))?.match(POSTING_ID)?.at(-1)?.toLowerCase(),
    list: !parameterId && (LIST_PAGE.test(route) || query.some(([key]) => LIST_PARAMETER.test(key))),
  };
}

/** A page of the same site that is laid out like the page of the job, for another one. */
function isAnotherJob(job: Place, later: Place): boolean {
  if (job.host !== later.host) return false;
  if (later.parameterId) return later.parameterId !== job.id;
  return !later.route.startsWith(job.route) && shapeOf(later.route).startsWith(shapeOf(job.route));
}

function shapeOf(route: string): string {
  return route.replace(/[^/#]*\d[^/#]*/gu, "*").replace(/\/[^/#*]{12,}$/u, "/*");
}
