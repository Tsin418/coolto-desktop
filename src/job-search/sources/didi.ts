import { regionOf } from "../cities.js";
import { foundJob, foundJobs } from "../found-job.js";
import { chineseKeyword } from "../keywords.js";
import { ELSEWHERE, object, rows, sections, string } from "../job-text.js";
import type { JobSearchSource } from "../types.js";

const NAME = "滴滴招聘";
/** It refuses 300. */
const PAGE = 100;
const MAX_PAGES = 3;

export const didiSource: JobSearchSource = {
  id: "didi", words: "zh", name: NAME, home: "https://talent.didiglobal.com/social/list/1",
  hosts: ["talent.didiglobal.com"], kinds: ["social"],
  skip: ({ city }) => regionOf(city) === "overseas" ? ELSEWHERE : undefined,
  search: async ({ keyword }, read, options) => {
    const pages = options?.once ? 1 : MAX_PAGES;
    const items: Record<string, unknown>[] = [];
    let total = 0;
    // The city is picked out here, so a search needs more than the first page of a common keyword.
    for (let page = 1; page <= pages && (page === 1 || items.length < total); page += 1) {
      const query = new URLSearchParams({ page: String(page), size: String(PAGE), recruitType: "1", jobName: chineseKeyword(keyword) });
      const data = object(object(await read.json(
        `https://talent.didiglobal.com/recruit-portal-service/api/job/front/list?${query}`)).data);
      const found = rows(data.items);
      total = Number(data.total) || 0;
      items.push(...found);
      if (found.length < PAGE) break;
    }
    return foundJobs(items.map((job) => foundJob("didi", NAME, {
      externalId: job.jdId, title: job.jobName, company: "滴滴", location: job.workArea,
      url: `https://talent.didiglobal.com/social/p/${encodeURIComponent(string(job.jdId))}`,
      // refreshTime is today for every job; the day it was created says more.
      updatedAt: job.createTime,
      text: sections([["岗位职责", job.jobDuty], ["任职要求", job.jobQualification]]),
    })), total);
  },
};
