import assert from "node:assert/strict";
import test from "node:test";

import { createExtractPageTool } from "../src/tools/extract-page.js";
import { parseJobLink } from "../src/desktop/main/jd-library/jd-ipc-validation.js";

const page = {
  url: "https://a.com/job/7?utm_source=x", title: "测试工程师 - 云杉仓配", headings: ["测试工程师"], jobData: ["{\"@type\":\"JobPosting\"}"],
  text: "测试工程师\n云杉仓配\n杭州\n任职要求\n1、熟悉接口测试\n云杉仓配是一家仓配公司",
  metaDescription: "", ogTitle: "", ogDescription: "", textTruncated: false, formFields: [],
};

test("the Agent is given the names of the open job, not the raw data of the page", async () => {
  const read = async (more = {}) => {
    const answer = await createExtractPageTool({ readActivePage: async () => ({ ...page, ...more }) }).execute("call", {});
    return JSON.parse((answer.content[0] as { text: string }).text.split("\n").slice(1).join("\n"));
  };
  const job = await read();
  assert.deepEqual(job.job, { title: "测试工程师", company: "云杉仓配", location: "杭州", sourceUrl: "https://a.com/job/7", requirementLines: 1 });
  assert.equal(job.jobData, undefined);
  assert.equal((await read({ text: "收件箱\n你好", title: "邮箱", headings: [], jobData: [] })).job, undefined);
});

test("reading a link for the form takes a link and nothing else", () => {
  assert.equal(parseJobLink(" https://a.com/1 "), "https://a.com/1");
  for (const bad of [undefined, "", 7, {}, `https://a.com/${"x".repeat(5000)}`]) assert.throws(() => parseJobLink(bad), /HTTPS/u);
});
