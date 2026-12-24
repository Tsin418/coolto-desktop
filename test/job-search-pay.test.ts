import assert from "node:assert/strict";
import test from "node:test";

import { payRange } from "../src/job-search/job-text.js";
import { monthlyPay } from "../src/job-search/pay.js";
import { payCurrency, paysEnough } from "../src/desktop/renderer/src/find-jobs/found-job-pay.js";
import { shownJobs } from "../src/desktop/renderer/src/find-jobs/job-list-filter.js";
import type { FoundJobView } from "../src/desktop/shared/types.js";

const job = (pay: string | null, sourceId = "ncss") => ({ id: pay ?? "none", pay, sourceId, dismissed: false, years: null, alsoOn: [], updatedAt: null }) as unknown as FoundJobView;

test("pay is read as a month's amount only where the wording is certain", () => {
  const amount = (pay: string | null, source?: string) => monthlyPay(job(pay, source));
  assert.deepEqual(amount("8–12K/月"), { currency: "CNY", amount: 12_000 });
  assert.deepEqual(amount(payRange(240_000, 360_000, "CNY", "yearly")), { currency: "CNY", amount: 30_000 });
  assert.deepEqual(amount(payRange(200, 0, "CNY", "daily")), { currency: "CNY", amount: 4_350 });
  assert.deepEqual(amount(payRange(100, 100, "HKD", "hourly")), { currency: "HKD", amount: 17_400 });
  assert.deepEqual(amount("月薪32,315元", "hk-government"), { currency: "HKD", amount: 32_315 });
  assert.deepEqual(amount("全職 ： 月薪 港幣 139,825 元 (另加約滿 酬金 ) 兼職 ： 時薪 港幣 796 元", "hk-government"), { currency: "HKD", amount: 139_825 });
  assert.deepEqual(amount("時薪 港幣 100 元", "hk-government"), { currency: "HKD", amount: 17_400 });
  for (const unknown of [null, "面议", payRange(90_000, 120_000, "USD", "year"), payRange(1, 2, "CNY", ""), "Competitive salary"]) {
    assert.equal(amount(unknown), null, String(unknown));
  }
});

test("a least pay hides only jobs that state less in the same currency", () => {
  const jobs = [job("8–12K/月"), job("3–5K/月"), job(null), job("USD 1,000 / month", "jobicy"), job("月薪9,000元", "hk-government")];
  assert.equal(payCurrency(jobs), "CNY");
  assert.equal(payCurrency([job(null)]), undefined);
  assert.equal(paysEnough(jobs[1]!, "any"), true);
  const shown = shownJobs(jobs, { updated: "any", years: "any", pay: "CNY:10000", source: "", dismissed: false });
  assert.deepEqual(shown.map(({ pay }) => pay), ["8–12K/月", null, "USD 1,000 / month", "月薪9,000元"]);
});
