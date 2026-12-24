import assert from "node:assert/strict";
import test from "node:test";

import { offerForm, offerOf } from "../src/desktop/renderer/src/tracker/offer-form.js";
import { emptyOffer, monthlySalary, parseOffer, yearlySalary } from "../src/tracker/offer.js";

test("daily and hourly pay are kept, and compare with a monthly salary by 21.75 days of 8 hours", () => {
  const daily = parseOffer({ ...emptyOffer(), salary: 200, salaryPeriod: "day", salaryMonths: null });
  assert.equal(monthlySalary(daily), 4_350);
  assert.equal(yearlySalary(daily), 52_200);
  assert.equal(monthlySalary({ ...daily, salary: 30, salaryPeriod: "hour" }), 5_220);
  assert.equal(monthlySalary({ ...daily, salary: 120_000, salaryPeriod: "year" }), 10_000);
  assert.equal(monthlySalary({ ...daily, salary: 9_000, salaryPeriod: "month", salaryMonths: 15 }), 9_000);
  assert.throws(() => parseOffer({ ...daily, salaryPeriod: "week" }), /薪资周期无效/u);
});

test("the form gives a daily pay back as it was typed, without months a year", () => {
  const offer = { ...emptyOffer(), salary: 200.5, salaryPeriod: "day" as const };
  assert.deepEqual(offerOf({ ...offerForm(offer), salaryMonths: "14" }), offer);
});
