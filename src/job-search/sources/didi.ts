import { regionOf } from "../cities.js";
import { foundJob, foundJobs } from "../found-job.js";
import { chineseKeyword } from "../keywords.js";
import { object, rows, sections, string } from "../job-text.js";
import type { JobSearchSource } from "../types.js";

const NAME = "滴滴招聘";

export const didiSource: JobSearchSource = {
  id: "didi", name: NAME, home: "https://talent.didiglobal.com/social/list/1",
  hosts: ["talent.didiglobal.com"], kinds: ["social"],
  skip: ({ city }) => regionOf(city) === "overseas" ? "这里只有中国的岗位" : undefined,
  search: async ({ keyword }, read) => {
    const query = new URLSearchParams({ page: "1", size: "50", recruitType: "1", jobName: chineseKeyword(keyword) });
    const data = object(object(await read.json(
      `https://talent.didiglobal.com/recruit-portal-service/api/job/front/list?${query}`)).data);
    return foundJobs(rows(data.items).map((job) => foundJob("didi", NAME, {
      externalId: job.jdId, title: job.jobName, company: "滴滴", location: job.workArea,
      url: `https://talent.didiglobal.com/social/p/${encodeURIComponent(string(job.jdId))}`,
      // refreshTime is today for every job; the day it was created says more.
      updatedAt: job.createTime,
      text: sections([["岗位职责", job.jobDuty], ["任职要求", job.jobQualification]]),
    })), data.total);
  },
};
