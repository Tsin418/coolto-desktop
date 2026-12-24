/**
 * A fixed set of searches of three kinds of job seekers and what each has to put first, keep and
 * leave out. The names of the jobs are written as public job sites write them; no site is asked.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { foundJob } from "../src/job-search/found-job.js";
import { englishKeyword } from "../src/job-search/keywords.js";
import { matchJobs, scoreLevel } from "../src/job-search/match.js";
import type { JobKind } from "../src/job-search/types.js";

interface Case {
  keyword: string;
  city: string;
  kind: JobKind;
  /** Named like the wanted job: the first group of the list. */
  best: string[];
  /** Related only: listed below every one of `best`. */
  below?: string[];
  /** Not listed at all. */
  never: string[];
}

/** "title@place"; a place of its own only where the city matters. */
const CASES: Case[] = [
  { keyword: "产品实习", city: "上海", kind: "campus",
    best: ["产品经理实习生", "Agent产品实习生@北京市、上海市", "产品运营实习生", "AI产品助理实习", "Product Intern"],
    below: ["机械产品设计实习生", "系统设计和产品安全认证支持实习生", "产品研发类实习生"],
    never: ["销售实习生", "产品经理", "产品实习生@杭州"] },
  { keyword: "运营实习", city: "上海或远程", kind: "campus",
    best: ["用户运营实习生", "内容运营实习", "新媒体运营实习生", "Operations Internship", "社群运营实习生@远程"],
    never: ["运维实习生", "用户运营实习生@北京"] },
  { keyword: "后端", city: "上海", kind: "social",
    best: ["后端工程师", "服务端开发工程师", "后台开发工程师", "Java开发工程师", "Backend Developer", "Server Engineer", "服务器开发工程师"],
    never: ["前端开发工程师", "后台运营专员"] },
  { keyword: "backend engineer", city: "Singapore", kind: "social",
    best: ["Backend Developer@Singapore", "Back-End Software Engineer@Singapore", "服务端开发工程师@新加坡"],
    never: ["Frontend Engineer@Singapore", "Data Engineer@Singapore", "Backend Developer@London"] },
  { keyword: "golang", city: "", kind: "social",
    best: ["Go开发工程师", "Go Developer", "Golang Engineer"], never: ["Google Ads Specialist", "Go-to-Market Manager"] },
  { keyword: "数据分析", city: "香港", kind: "social",
    best: ["Data Analyst@Hong Kong", "Data Analytics Associate@Hong Kong", "數據分析師@香港", "Commercial Data Analyst@Hong Kong"],
    below: ["Business Analyst@Hong Kong", "Data Scientist@Hong Kong"],
    never: ["Senior Project Officer@香港", "Data Analyst@Singapore"] },
  { keyword: "金融分析", city: "香港", kind: "social",
    best: ["Financial Analyst@Hong Kong", "Finance Analyst@Hong Kong", "金融分析师@香港"],
    below: ["Investment Analyst@Hong Kong"], never: ["Marketing Manager@Hong Kong"] },
  { keyword: "风控", city: "香港", kind: "social",
    best: ["Risk Analyst@Hong Kong", "風險管理主任@香港", "Risk Management Associate@Hong Kong"], never: ["Sales Associate@Hong Kong"] },
  { keyword: "量化研究", city: "", kind: "social", best: ["Quantitative Researcher", "量化研究员"], never: ["UX Writer"] },
  { keyword: "产品经理", city: "", kind: "social",
    best: ["产品经理", "AI产品经理", "产品策划", "Product Manager", "Product Owner"], below: ["产品工程师"], never: ["项目经理"] },
  { keyword: "前端", city: "", kind: "social",
    best: ["前端开发工程师", "Web前端", "Web开发工程师", "H5开发", "小程序开发", "Vue开发", "React Developer", "UI Engineer"],
    never: ["UI设计师", "Web Designer", "网页设计", "后端开发工程师", "Web3 Marketing"] },
  { keyword: "frontend developer", city: "", kind: "social",
    best: ["React Developer", "UI Engineer", "Web Developer", "Frontend Engineer"], never: ["React Native Developer", "Backend Developer"] },
  { keyword: "后端", city: "", kind: "social",
    best: ["Go开发工程师", "Java开发", "Python开发工程师", "Golang Developer", "PHP开发"],
    never: ["SQL Server Engineer", "Python数据分析", "Django讲师", "Java讲师", "Business Developer"] },
  { keyword: "engineer", city: "", kind: "social", best: ["Software Developer"],
    never: ["Business Developer", "Developer Relations Manager", "Developer Advocate", "Real Estate Developer"] },
  { keyword: "数据", city: "", kind: "social",
    best: ["Data Analyst", "数据分析师", "Data Engineer", "数据开发工程师"], never: ["财务分析"] },
  { keyword: "测试", city: "", kind: "social", best: ["测试工程师", "QA Engineer", "SDET"], never: ["运维工程师"] },
  { keyword: "运营实习生", city: "", kind: "campus", best: ["运营实习生", "Operation Intern"], never: ["运维实习生"] },
];

for (const [at, { keyword, city, kind, best, below = [], never }] of CASES.entries()) {
  test(`${at + 1}. ${keyword} / ${city || "any city"} / ${kind}`, () => {
    const names = [...best, ...below, ...never];
    const jobs = names.map((name, index) => {
      const [title, location = city.split(/或|、/u)[0] || "上海"] = name.split("@");
      return foundJob("tencent", "腾讯招聘", {
        externalId: index, title, company: `公司${index}`, location, url: `https://example.com/${at}/${index}`, text: "",
      })!;
    });
    const found = new Map(matchJobs(jobs, { keyword, city, kind }).map(({ job, score }) => [names[Number(job.id.split(":")[1])]!, score]));
    for (const name of best) assert.equal(scoreLevel(found.get(name) ?? 0), 3, `${name} is named like it: ${found.get(name)}`);
    for (const name of below) assert.ok(found.has(name) && scoreLevel(found.get(name)!) < 3, `${name} is only related: ${found.get(name)}`);
    for (const name of never) assert.ok(!found.has(name), `${name} is not wanted`);
  });
}

test("sites in English can be asked for the words of finance and of server work", () => {
  assert.deepEqual(["金融分析", "量化研究", "风控", "投行", "服务端开发", "后台开发工程师"].map(englishKeyword),
    ["financial analyst", "quantitative research", "risk", "investment banking", "backend engineer", "backend engineer"]);
});
