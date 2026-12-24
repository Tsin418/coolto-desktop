import { regionOf } from "../cities.js";
import { foundJob, foundJobs } from "../found-job.js";
import { keywordScore } from "../keywords.js";
import { ELSEWHERE, list, object, rows, sections, string } from "../job-text.js";
import type { JobSearchSource } from "../types.js";

const NAME = "香港政府职位";
const HOME = "https://csboa.csb.gov.hk/Redirect_JVE_tc.html";
/** The end date of a post that takes applications all year. */
const NO_END = /^2099-/u;

/** Open data of the Civil Service Bureau: one file with every vacancy, without an address for each. */
export const hkGovernmentSource: JobSearchSource = {
  id: "hk-government", name: NAME, home: HOME,
  hosts: ["www.csb.gov.hk"], kinds: ["social"],
  skip: ({ city }) => regionOf(city) === "hongkong" ? undefined : ELSEWHERE,
  search: async ({ keyword }, read) => {
    const files = await Promise.all(["tc", "en"].map(async (language) =>
      object(await read.json(`https://www.csb.gov.hk/datagovhk/gov-vacancies/gov-job-vacancies-${language}.json`))));
    const [chinese = [], english = []] = files.map((file) => rows(object(rows(file.common)[0]).vacancies));
    const names = new Map(english.map((job) => [string(job.jobid), job]));
    const jobs = chinese.map((job) => {
      const other = names.get(string(job.jobid)) ?? {};
      const title = [string(job.jobname), string(other.jobname)].filter(Boolean).join(" / ");
      return foundJob("hk-government", NAME, {
        externalId: job.jobid, title, company: job.deptnamejve, location: "香港",
        url: `${HOME}?jobid=${encodeURIComponent(string(job.jobid))}`, pay: string(job.entrypay) || null,
        updatedAt: job.pubdate, closesAt: NO_END.test(string(job.enddate)) ? null : job.enddate,
        text: sections([["岗位职责", job.duties], ["任职要求", job.entreq], ["学历", list(job.academic).join("、")],
          ["聘用条款", job.appterm], ["申请方式", job.appmethod], ["申请须知", job.appnotes]]),
        notice: "除非另有说明，申请人须为香港永久性居民",
      });
    });
    return foundJobs(jobs.filter((job) => job && keywordScore(keyword, job.title, job.text) > 0), undefined);
  },
};
