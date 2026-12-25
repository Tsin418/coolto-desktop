import assert from "node:assert/strict";
import test from "node:test";

import { foundJob } from "../src/job-search/found-job.js";
import { matchJobs } from "../src/job-search/match.js";

test("what a followed campus careers page lists is a campus job, whatever its title says", () => {
  const job = foundJob("moka/campus/acme/1", "公司官网", {
    externalId: "1", title: "产品经理", company: "Acme", location: "上海", url: "https://app.mokahr.com/campus-recruitment/acme/1#/job/1", text: "",
  })!;
  const found = (kind: "campus" | "social") => matchJobs([job], { keyword: "产品经理", city: "上海", kind }).length;
  assert.deepEqual([found("campus"), found("social")], [1, 0]);
});
