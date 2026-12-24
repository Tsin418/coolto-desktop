import { onlyCity, regionOf } from "../cities.js";
import { foundJob, foundJobs } from "../found-job.js";
import { chineseKeyword } from "../keywords.js";
import { lines, list, object, rows, sections, string } from "../job-text.js";
import type { JobSearchQuery, JobSearchSource } from "../types.js";

const NAME = "国家大学生就业服务平台";
const SITE = "https://www.ncss.cn/student/jobs";

/** The state platform for graduates. `offset` is a page number, and 20 is the most one page holds. */
export const ncssSource: JobSearchSource = {
  id: "ncss", name: NAME, home: `${SITE}/index.html`,
  hosts: ["www.ncss.cn"], kinds: ["campus"],
  skip: ({ city }) => ["hongkong", "overseas"].includes(regionOf(city)) ? "这里只有内地的岗位" : undefined,
  moreUrl: (query) => `${SITE}/index.html?${parameters(query)}`,
  search: async (query, read) => {
    const pages = await Promise.all([1, 2].map(async (page) =>
      object(object(await read.json(`${SITE}/jobslist/ajax/?${parameters(query)}&offset=${page}&limit=20`)).data)));
    const total = object(pages[0]?.pagenation).count;
    // A row names only the province, but every row is of the city that was asked for.
    const city = onlyCity(query.city);
    const place = (province: unknown) => city?.gb && city.zh !== string(province) ? `${string(province)}${city.zh}` : province;
    return foundJobs(pages.flatMap((page) => rows(page.list)).map((job) => foundJob("ncss", NAME, {
      externalId: job.jobId, title: job.jobName, company: job.recName, location: place(job.areaCodeName),
      url: `${SITE}/${encodeURIComponent(string(job.jobId))}/detail.html`,
      pay: monthPay(job.lowMonthPay, job.highMonthPay), updatedAt: job.updateDate ?? job.publishDate, complete: false,
      text: sections([["", [
        fact("学历", job.degreeName), fact("专业", job.major), fact("招聘人数", job.headCount), fact("信息来源", job.sourcesNameCh),
      ].filter(Boolean).join("\n")]]),
    })), total);
  },
  detail: async (job, read) => {
    const html = await read.text(job.url);
    const [, body = ""] = /<div class="mainContent mainContent-geshi">([\s\S]*?)<\/div>\s*<\/div>/u.exec(html) ?? [];
    const place = lines(/<div class="site-tag">([^<]{2,60})<\/div>/u.exec(html)?.[1]);
    const text = [spread(lines(body)), job.text].filter(Boolean).join("\n\n");
    return { ...job, complete: true, text, location: place || job.location };
  },
};

/** Many texts come as one line: "主要职责1、…；2、…任职要求1、…". */
function spread(text: string): string {
  if (text.split("\n").length > 3) return text;
  return text.replace(/(?<=[^\n\d.])(?=\d{1,2}[、.．](?!\d))/gu, "\n")
    .replace(/(?<=[^\n])(?=(?:主要职责|岗位职责|工作职责|工作内容|职位描述|任职要求|任职资格|岗位要求|职位要求|福利待遇)[：:\n]?)/gu, "\n");
}

function parameters({ keyword, city }: JobSearchQuery): string {
  return new URLSearchParams({ jobName: chineseKeyword(keyword), areaCode: onlyCity(city)?.gb ?? "" }).toString();
}

function fact(name: string, value: unknown): string {
  return string(value) ? `${name}：${string(value)}` : "";
}

/** Given in thousands of yuan a month; zero stands for "to be discussed". */
function monthPay(low: unknown, high: unknown): string | null {
  const amounts = list([low, high]).map(Number).filter((amount) => amount > 0);
  return amounts.length ? `${[...new Set(amounts)].join("–")}K/月` : null;
}
