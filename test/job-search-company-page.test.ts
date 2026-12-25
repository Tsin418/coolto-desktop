import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

import type { JobSourceReport } from "../src/desktop/shared/types.js";
import { shownJobs } from "../src/desktop/renderer/src/find-jobs/job-list-filter.js";
import { overseasFirst } from "../src/desktop/renderer/src/find-jobs/overseas-first.js";
import { companyReading } from "../src/desktop/renderer/src/find-jobs/source-trouble.js";
import { setLocale, translate, translateFormat } from "../src/desktop/renderer/src/i18n/locale.js";

const report = (name: string, state: JobSourceReport["state"], followed = true): JobSourceReport => ({
  id: name, name, home: "", moreUrl: null, state, kept: 0, read: 0, total: null, message: null, readAt: null,
  ...(followed ? { followed: true as const } : {}),
});

test("the followed companies are named by what became of each", () => {
  assert.equal(companyReading([report("腾讯招聘", "done", false)]), undefined);
  assert.deepEqual(companyReading([report("腾讯招聘", "done", false), report("Figma", "done"), report("Linear", "waiting"), report("Palantir", "failed")]),
    { searched: ["Figma"], reading: ["Linear"] });
});

test("the one chip of the company pages narrows the list to their jobs", () => {
  const job = (id: string, sourceName: string, alsoOn: string[] = []) => ({ id, sourceId: id, sourceName, alsoOn, dismissed: false,
    updatedAt: null, years: null, pay: null });
  const jobs = [job("a", "公司官网"), job("b", "Workable", ["公司官网"]), job("c", "Workable")] as never;
  const shown = shownJobs(jobs, { updated: "any", years: "any", pay: "any", source: "followed", dismissed: false }, "公司官网");
  assert.deepEqual(shown.map(({ id }) => id), ["a", "b"]);
});

test("in English the overseas ones come first; in Chinese the order stays", () => {
  const list = [{ id: "boss" }, { id: "linkedin" }, { id: "jobsdb" }, { id: "indeed" }];
  const overseas = ({ id }: { id: string }) => id !== "boss";
  setLocale("en-US");
  assert.deepEqual(overseasFirst(list, overseas).map(({ id }) => id), ["linkedin", "jobsdb", "indeed", "boss"]);
  assert.equal(translate("公司官网"), "Company site");
  assert.equal(translate("还没查看"), "Not checked yet");
  assert.equal(translate("先填岗位关键词"), "Type a job title or keyword first");
  assert.equal(translateFormat("{names} 等 {count} 家", { names: "Figma", count: 9 }), "Figma and more, 9 companies");
  setLocale("zh-CN");
  assert.deepEqual(overseasFirst(list, overseas), list);
});

test("a company that was never read does not claim that nothing fits", async () => {
  const card = await readFile(new URL("../src/desktop/renderer/src/find-jobs/FollowedCompany.vue", import.meta.url), "utf8");
  assert.match(card, /checkedAt\) return translate\("还没查看"\)/u);
  assert.match(card, /v-else-if="!company\.problem && company\.checkedAt"/u);
  const sites = await readFile(new URL("../src/desktop/renderer/src/find-jobs/JobSearchSites.vue", import.meta.url), "utf8");
  assert.match(sites, /!keyword\.trim\(\)[\s\S]*先填岗位关键词/u);
});
