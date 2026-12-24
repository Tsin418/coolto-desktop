/**
 * The address of the page something was copied from, kept as the link of a job only when it is the
 * page of one job: a list, a chat or a search page shows other jobs tomorrow.
 */
import { withoutTracking } from "../source.js";

const MAX_LENGTH = 2048;
/** Parts of an address that name a list, a search, a chat or a start page. */
const NOT_ONE_JOB = /\/(?:chat|im|messaging|messages?|msg|search|sou|so|feed|recommend|job-recommend|collections|joblist|job-list|jobs-list|list|home|index|inbox|mail)(?=[/.?#]|$)/iu;
/** A name of its own at the end: a number, a long key, or a slug below "jobs" or "positions". */
const ONE_JOB = /\d{4}|(?=[\w~-]*\d)[\w~-]{10,}|\/(?:jobs?|job_detail|jobdetail|positions?|careers?|openings?|vacanc(?:y|ies)|intern|roles?)\/[^/?#]*[\p{L}\d][^/?#]*/iu;
const NAMING_QUERY = /(?:^|[?&])(?:jobid|job_id|postid|positionid|position_id|gh_jid|jk|id)=[\w-]{3,}/iu;

export function jobAddressOfPage(value: string): string | null {
  let url: URL;
  try { url = new URL(value.trim()); } catch { return null; }
  if (!["http:", "https:"].includes(url.protocol)) return null;
  url.username = url.password = "";
  if (url.hash.includes(":~:")) url.hash = url.hash.slice(0, url.hash.indexOf(":~:"));
  const clean = withoutTracking(selectedJob(url)).toString();
  return clean.length <= MAX_LENGTH && isOneJob(new URL(clean)) ? clean : null;
}

/** LinkedIn and Indeed show the chosen job beside their list; that job has a page of its own. */
function selectedJob(url: URL): URL {
  const host = url.hostname.replace(/^(?:www|[a-z]{2})\./u, "");
  const linked = url.searchParams.get("currentJobId");
  if (host === "linkedin.com" && linked && /^\d+$/u.test(linked)) return new URL(`https://www.linkedin.com/jobs/view/${linked}/`);
  const indeed = url.searchParams.get("vjk");
  if (/(?:^|\.)indeed\.com$/u.test(url.hostname) && indeed && /^[0-9a-f]{8,32}$/iu.test(indeed)) {
    return new URL(`${url.origin}/viewjob?jk=${indeed}`);
  }
  return url;
}

function isOneJob(url: URL): boolean {
  const route = `${url.pathname}${/^#!?\//u.test(url.hash) ? url.hash.slice(1) : ""}`;
  if (NOT_ONE_JOB.test(route)) return false;
  // "zhipin.com/web/geek/job?query=…" and "liepin.com/zhaopin/?key=…" are searches.
  if (/\/web\/geek\/|^\/zhaopin\/?$/iu.test(url.pathname)) return false;
  return ONE_JOB.test(route) || NAMING_QUERY.test(`${url.search}${url.hash}`);
}
