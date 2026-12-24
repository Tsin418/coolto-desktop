import assert from "node:assert/strict";
import test from "node:test";

import { applicationRecord, fakePage, FakeNode, loadComponent, mountSfc, registerSfc, settle } from "./support/tracker-sfc.js";

// On many sites the user presses submit and then says so on the task page. The record that this
// creates went on saying "提交结果待核验", with nothing left that anybody could verify.
registerSfc(["ApplicationDetailPanel", "ApplicationFacts"]);

const evidence = async (status: "confirmed" | "pending"): Promise<string> => {
  let root!: FakeNode;
  root = new FakeNode("body");
  (globalThis as any).window = { ...fakePage(() => root).window, coolto: {} };
  const view = mountSfc(await loadComponent("ApplicationDetailPanel"), {
    application: { ...applicationRecord("app-a"), source: "browser" }, references: { jds: [], resumes: [] },
    detail: { statusEvents: [], interviews: [], notes: [], reminders: [] },
    submissionReceipt: { status, createdAt: "2026-12-22T19:44:18.000Z", resumeContentHash: "a".repeat(64) },
  });
  await settle();
  const text = view.root.byClass("tracker-detail-list")[0]!.text;
  view.unmount();
  return text;
};

test("the evidence of a submission says who confirmed it", async () => {
  assert.match(await evidence("confirmed"), /已确认提交/u);
  const byUser = await evidence("pending");
  assert.match(byUser, /由你确认已提交/u);
  assert.doesNotMatch(byUser, /待核验/u);
});
