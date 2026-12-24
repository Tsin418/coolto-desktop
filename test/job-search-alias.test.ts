import assert from "node:assert/strict";
import test from "node:test";

import { aliasOf } from "../src/job-search/alias.js";
import { foundJob, foundJobs } from "../src/job-search/found-job.js";
import { PoliteJobFetcher } from "../src/job-search/job-reader.js";
import { keywordScore } from "../src/job-search/keywords.js";
import { JobSearch } from "../src/job-search/search.js";
import type { JobSearchSource } from "../src/job-search/types.js";

const QUERY = { keyword: "后端", city: "上海", kind: "social" } as const;

/** A source that knows these titles by the word it was asked with. */
function source(id: string, titles: Record<string, string[] | Error>, asked: string[] = []): JobSearchSource {
  return {
    id, words: "zh", name: id, home: "https://example.com", hosts: [], kinds: ["social"],
    search: async ({ keyword }) => {
      asked.push(`${id}:${keyword}`);
      const known = titles[keyword] ?? [];
      if (known instanceof Error) throw known;
      return foundJobs(known.map((title) => foundJob(id, id, {
        externalId: title, title, company: id, location: "上海", url: `https://example.com/${id}/${encodeURIComponent(title)}`, text: "",
      })), known.length);
    },
  };
}
const searchOf = (...sources: JobSearchSource[]) => new JobSearch(new PoliteJobFetcher(async () => new Response()), Date.now, () => sources);

test("a source with few results is asked once in its other word, and both answers are one list", async () => {
  const asked: string[] = [];
  const search = searchOf(source("tencent", { 后端: ["后端工程师"], 后台开发: ["后台开发工程师", "后端工程师"] }, asked));
  const found = await search.run(QUERY);
  assert.deepEqual(found.matches.map(({ job }) => job.title).sort(), ["后台开发工程师", "后端工程师"]);
  assert.deepEqual([found.sources[0]!.read, found.sources[0]!.total, found.sources[0]!.state], [2, 2, "done"]);
  await search.run(QUERY);
  assert.deepEqual(asked, ["tencent:后端", "tencent:后台开发"], "a repeated search asks nothing again");
});

test("a source with enough results is not asked again, and only a few sources are in one search", async () => {
  const asked: string[] = [];
  const full = source("full", { 后端: ["后端工程师", "后端开发", "高级后端工程师"] }, asked);
  await searchOf(full, ...["a", "b", "c", "d", "e"].map((id) => source(id, {}, asked))).run(QUERY);
  assert.equal(asked.filter((call) => call.endsWith(":后台开发")).length, 3);
  assert.ok(!asked.includes("full:后台开发"));
});

test("a second question that fails leaves the first answer", async () => {
  const found = await searchOf(source("x", { 后端: ["后端工程师"], 后台开发: new Error("no") })).run(QUERY);
  assert.deepEqual([found.sources[0]!.state, found.matches.length], ["done", 1]);
});

test("every other word names the same role", () => {
  const titles: Array<[string, "zh" | "en", string]> = [
    ["后端", "zh", "后台开发工程师"], ["服务端开发", "zh", "后台开发"], ["后台开发", "zh", "后端开发"], ["前端", "zh", "Web开发工程师"],
    ["产品经理", "zh", "产品策划"], ["风控", "zh", "风险管理"], ["backend", "en", "Server Engineer"], ["frontend", "en", "Web Developer"],
    ["software engineer", "en", "Software Developer"], ["product manager", "en", "Product Owner"], ["quantitative", "en", "Quant Trader"],
  ];
  for (const [keyword, words, title] of titles) {
    assert.ok(aliasOf(keyword, words), keyword);
    assert.ok(keywordScore(keyword, title, "") >= 90, `${title} answers ${keyword}: ${keywordScore(keyword, title, "")}`);
  }
  assert.equal(aliasOf("会计", "zh"), undefined);
  assert.equal(aliasOf("constructor", "en"), undefined);
});
