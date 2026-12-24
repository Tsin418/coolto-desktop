import { chineseKeyword } from "../keywords.js";
import { foundJob, foundJobs } from "../found-job.js";
import { object, rows, sections, string } from "../job-text.js";
import { regionOf } from "../cities.js";
import type { JobSearchSource } from "../types.js";

const API = "https://careers.tencent.com/tencentcareer/api/post";
const NAME = "腾讯招聘";

/** The career site for experienced hires; the list has the duties, only the job itself the requirements. */
export const tencentSource: JobSearchSource = {
  id: "tencent", name: NAME, home: "https://careers.tencent.com/",
  hosts: ["careers.tencent.com"], kinds: ["social"],
  skip: ({ city }) => regionOf(city) === "overseas" ? "这里只有中国的岗位" : undefined,
  moreUrl: ({ keyword }) => `https://careers.tencent.com/search.html?${new URLSearchParams({ keyword: chineseKeyword(keyword) })}`,
  search: async ({ keyword }, read) => {
    const query = new URLSearchParams({
      timestamp: String(Date.now()), keyword: chineseKeyword(keyword), pageIndex: "1", pageSize: "100", language: "zh-cn", area: "cn",
    });
    const data = object(object(await read.json(`${API}/Query?${query}`)).Data);
    // Without any match the site answers with null instead of an empty list.
    const posts = data.Posts === null ? [] : rows(data.Posts);
    return foundJobs(posts.map((post) => foundJob("tencent", NAME, {
      externalId: post.PostId, title: post.RecruitPostName, company: "腾讯", location: post.LocationName,
      url: `https://careers.tencent.com/jobdesc.html?postId=${encodeURIComponent(string(post.PostId))}`,
      text: sections([["岗位职责", post.Responsibility]]), updatedAt: post.LastUpdateTime, complete: false,
    })), data.Count);
  },
  detail: async (job, read) => {
    const postId = job.id.slice("tencent:".length);
    const query = new URLSearchParams({ timestamp: String(Date.now()), postId, language: "zh-cn" });
    const post = object(object(await read.json(`${API}/ByPostId?${query}`)).Data);
    if (!string(post.Requirement) && !string(post.Responsibility)) throw new Error("这个岗位可能已经下线");
    return { ...job, complete: true, text: sections([
      ["岗位职责", post.Responsibility], ["任职要求", post.Requirement], ["加分项", post.ImportantItem],
    ]) };
  },
};
