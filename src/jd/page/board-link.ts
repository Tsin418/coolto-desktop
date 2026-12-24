/**
 * Career pages of common recruiting systems, and the public address where the same system hands out
 * its jobs as data. The page itself is often a program that shows nothing without a browser.
 */
export type BoardSystem = "lever" | "greenhouse" | "ashby" | "smartrecruiters" | "workable" | "workday" | "rippling" | "tencent";

export interface BoardLink {
  system: BoardSystem;
  api: string;
  /** How the system calls the company; not the name of the company. */
  board: string;
  /** Set for the address of one job. */
  jobId?: string;
  /** The answer holds every job of the company, so the page of this one job is tried first. */
  pageFirst?: boolean;
}

const KEY = /^[\w.-]{1,100}$/u;

export function boardLinkOf(url: URL): BoardLink | undefined {
  const parts = url.pathname.split("/").filter(Boolean);
  const link = systemOf(url, url.hostname.toLowerCase(), parts);
  const keys = [link?.board, link?.jobId].filter((key) => key !== undefined);
  return link && keys.every((key) => KEY.test(key)) ? link : undefined;
}

function systemOf(url: URL, host: string, parts: string[]): BoardLink | undefined {
  const [first = "", second = "", third = ""] = parts;
  const lever = /^jobs\.(eu\.)?lever\.co$/u.exec(host);
  if (lever && first) {
    const api = `https://api.${lever[1] ?? ""}lever.co/v0/postings/${first}`;
    return second ? { system: "lever", board: first, jobId: second, api: `${api}/${second}?mode=json` }
      : { system: "lever", board: first, api: `${api}?mode=json` };
  }
  if (/^(?:job-)?boards\.greenhouse\.io$/u.test(host)) {
    const embedded = first === "embed" ? url.searchParams.get("for") ?? "" : "";
    const board = embedded || (first === "embed" ? "" : first);
    const jobId = embedded ? url.searchParams.get("token") : second === "jobs" ? third : url.searchParams.get("gh_jid");
    const api = `https://boards-api.greenhouse.io/v1/boards/${board}/jobs`;
    if (!board) return undefined;
    return jobId ? { system: "greenhouse", board, jobId, api: `${api}/${jobId}` } : { system: "greenhouse", board, api };
  }
  if (host === "jobs.ashbyhq.com" && first) {
    const api = `https://api.ashbyhq.com/posting-api/job-board/${first}?includeCompensation=true`;
    return second ? { system: "ashby", board: first, jobId: second, api, pageFirst: true } : { system: "ashby", board: first, api };
  }
  if (/^(?:jobs|careers)\.smartrecruiters\.com$/u.test(host) && first) {
    const api = `https://api.smartrecruiters.com/v1/companies/${first}/postings`;
    const jobId = /^\d+/u.exec(second)?.[0];
    return jobId ? { system: "smartrecruiters", board: first, jobId, api: `${api}/${jobId}` }
      : second ? undefined : { system: "smartrecruiters", board: first, api: `${api}?limit=100` };
  }
  if (host === "apply.workable.com" && first && !["api", "j"].includes(first)) {
    const api = `https://apply.workable.com/api/v1/widget/accounts/${first}?details=true`;
    return second === "j" && third ? { system: "workable", board: first, jobId: third, api } : { system: "workable", board: first, api };
  }
  const workday = /^([\w-]+)\.wd\d+\.myworkdayjobs\.com$/u.exec(host)?.[1];
  const site = workday ? parts.filter((part) => !/^[a-z]{2}-[A-Z]{2}$/u.test(part)) : [];
  if (workday && site[1] === "job" && site.length >= 3) {
    return { system: "workday", board: workday, jobId: site.at(-1)!, api: `https://${host}/wday/cxs/${workday}/${site.join("/").replace(/\/apply.*$/u, "")}` };
  }
  if (host === "ats.rippling.com" && first && second === "jobs" && third) {
    return { system: "rippling", board: first, jobId: third, api: `https://api.rippling.com/platform/api/ats/v1/board/${first}/jobs/${third}` };
  }
  const post = host === "careers.tencent.com" && /jobdesc/iu.test(first) ? url.searchParams.get("postId") : null;
  return post ? { system: "tencent", board: "tencent", jobId: post,
    api: `https://careers.tencent.com/tencentcareer/api/post/ByPostId?timestamp=1&postId=${post}&language=zh-cn` } : undefined;
}
