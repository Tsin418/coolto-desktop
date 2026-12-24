import { regionOf } from "../cities.js";
import { foundJob, foundJobs } from "../found-job.js";
import { chineseKeyword } from "../keywords.js";
import { ELSEWHERE, list, object, rows, sections, string, SITE_CHANGED } from "../job-text.js";
import type { JobReader, JobSearchQuery, JobSearchSource } from "../types.js";

const NAME = "百度招聘";
const SITE = "https://talent.baidu.com/jobs";

/** The page itself carries its first ten results; more of them need a call that was never tested. */
export const baiduSource: JobSearchSource = {
  id: "baidu", words: "zh", name: NAME, home: `${SITE}/social-list`,
  hosts: ["talent.baidu.com"], kinds: ["social", "campus"],
  skip: ({ city }) => regionOf(city) === "overseas" ? ELSEWHERE : undefined,
  moreUrl: (query) => addresses(query)[0]!,
  search: async (query, read, options) => {
    const asked = options?.once ? addresses(query).slice(0, 1) : addresses(query);
    const pages = await Promise.all(asked.map((url) => pageOf(url, read)));
    const totals = pages.map(({ total }) => typeof total === "number" ? total : 0);
    return foundJobs(pages.flatMap(({ recruitType, listDetailData }) => rows(listDetailData).map((job) =>
      foundJob("baidu", NAME, {
        externalId: job.postId, title: string(job.name).replace(/[：:]?（J\d+）$/u, ""), company: "百度",
        location: list(string(job.workPlace).split(",")).join("、"),
        url: `${SITE}/detail/${encodeURIComponent(string(recruitType) || "SOCIAL")}/${encodeURIComponent(string(job.postId))}`,
        updatedAt: job.updateDate ?? job.publishDate,
        text: sections([["岗位职责", job.workContent], ["任职要求", job.serviceCondition]]),
      }))), totals.reduce((sum, total) => sum + total, 0));
  },
};

function addresses({ keyword, kind }: JobSearchQuery): string[] {
  const search = encodeURIComponent(chineseKeyword(keyword));
  return kind === "campus"
    ? [`${SITE}/list?search=${search}&recruitType=INTERN`, `${SITE}/list?search=${search}`]
    : [`${SITE}/social-list?search=${search}`];
}

async function pageOf(url: string, read: JobReader): Promise<Record<string, unknown>> {
  const html = await read.text(url);
  const start = html.indexOf("window.__INITIAL_DATA__");
  const data = start < 0 ? undefined : firstObject(html, html.indexOf("{", start));
  if (!data) throw new Error(SITE_CHANGED);
  return object(object(data).listData);
}

/** The object literal that begins here. It is JSON, but for values that are `undefined`. */
export function firstObject(html: string, start: number): unknown {
  let depth = 0;
  let quoted = false;
  for (let at = start; start >= 0 && at < html.length; at += 1) {
    const char = html[at];
    if (quoted) {
      if (char === "\\") at += 1;
      else if (char === '"') quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === "{") depth += 1;
    else if (char === "}" && (depth -= 1) === 0) {
      try { return JSON.parse(html.slice(start, at + 1).replace(/:undefined(?=[,}])/gu, ":null")); } catch { return undefined; }
    }
  }
  return undefined;
}
