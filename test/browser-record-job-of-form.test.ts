import assert from "node:assert/strict";
import test from "node:test";

import "./support/browser-electron-stub.js";
import type { JdRecord } from "../src/api/types.js";

const { BrowserPageForms } = await import("../src/desktop/main/browser/browser-page-forms.js");
const { jobOfTrail } = await import("../src/desktop/main/browser/browser-job-trail.js");

const SITE = "https://hr.example";
const job = (id: string, number: number) => ({ id, title: `Job ${id}`, company: "Acme", sourceUrl: `${SITE}/jobs/${number}` }) as JdRecord;

test("a form that waits to be recorded stays with its job while the user reads the next one", async () => {
  const trail = [`${SITE}/jobs/2222222`, `${SITE}/jobs`, `${SITE}/jobs/1111111/apply?token=secret`, `${SITE}/jobs/1111111`];
  const tab = { id: "tab", view: {}, getState: () => ({ title: "Job b", url: trail[0] }) };
  const forms = new BrowserPageForms({
    tabs: () => ({ activeTab: () => tab, trail: () => trail }) as never,
    taken: () => false, mayWrite: () => true, handOver: () => undefined, changed: () => undefined,
  });
  forms.setJobLookup(async (pages) => {
    const found = jobOfTrail(pages, [job("a", 1111111), job("b", 2222222)]);
    return found && { jdId: found.id, title: found.title, company: "Acme", url: found.sourceUrl };
  });
  assert.equal((await forms.jobOfPage())?.job?.jdId, "b");
  const recorded = await forms.jobOfPage(trail[2]);
  assert.deepEqual([recorded?.job?.jdId, recorded?.page.url], ["a", `${SITE}/jobs/1111111/apply`]);
  assert.equal((await forms.jobOfPage("https://gone.example/"))?.job?.jdId, "b");
});
