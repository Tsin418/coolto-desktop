import assert from "node:assert/strict";
import test from "node:test";
import { nextTick, ref } from "vue";

import type { ApplicationOffer, ApplicationRecord, ApplicationStatus } from "../src/desktop/shared/types.js";
import { prefilledApplicationForm, toCreateInput } from "../src/desktop/renderer/src/tracker/application-form.js";
import { emptyOffer } from "../src/tracker/offer.js";

// These two are written for the bundler, which the type check of the tests does not follow.
const load = (name: string): Promise<any> => import(`../src/desktop/renderer/src/tracker/${name}.js`);
const { useRecordApplication } = await load("use-record-application");
const { useStatusChange } = await load("use-status-change");

const app = (id: string, status: ApplicationStatus) => ({ id, companyName: id, roleName: "BE", status }) as ApplicationRecord;

function statusChanges(...items: ApplicationRecord[]) {
  const stored = new Map(items.map((item) => [item.id, item]));
  const saves: Array<[string, ApplicationStatus, boolean]> = [];
  const asked: ApplicationStatus[] = [];
  let failAt: string | undefined;
  const change = useStatusChange({
    find: (id: string) => stored.get(id),
    ask: (_application: ApplicationRecord, target: ApplicationStatus) => { asked.push(target); },
    save: async (application: ApplicationRecord, target: ApplicationStatus, _reason: unknown, correction: boolean) => {
      if (application.id === failAt) throw new Error("changed elsewhere");
      saves.push([application.id, target, correction]);
      stored.set(application.id, { ...application, status: target });
    },
    saved: async () => undefined,
  });
  return { ...change, asked, saves, stored, fail: (id: string) => { failAt = id; } };
}

test("a step is saved at once; a refusal and a further round ask for their note first", async () => {
  const page = statusChanges(app("a", "applied"), app("b", "interviewing"));
  await page.change(page.stored.get("a")!, "offer");
  assert.deepEqual(page.saves, [["a", "offer", false]]);
  await page.change(page.stored.get("b")!, "interviewing");
  await page.change(page.stored.get("b")!, "rejected");
  assert.deepEqual(page.asked, ["interviewing", "rejected"]);
  assert.equal(page.saves.length, 1);
});

test("a step taken back is a correction in the history, also where a normal step leads back", async () => {
  const page = statusChanges(app("a", "applied"), app("b", "interviewing"));
  await page.changeMany([page.stored.get("a")!, page.stored.get("b")!], "no_response");
  assert.match(page.done.value!.label, /2 条投递/u);
  await page.undo();
  assert.deepEqual([...page.stored.values()].map((item) => item.status), ["applied", "interviewing"]);
  assert.deepEqual(page.saves.slice(2).map(([id, , correction]: [string, string, boolean]) => [id, correction]), [["a", true], ["b", true]]);
  assert.equal(page.done.value, undefined);
});

test("when one of several cannot be saved, those before it can still be taken back", async () => {
  const page = statusChanges(app("a", "applied"), app("b", "applied"), app("c", "applied"));
  page.fail("b");
  await page.changeMany([...page.stored.values()], "no_response");
  assert.deepEqual(page.done.value?.previous, [{ id: "a", status: "applied" }]);
});

function recording(duplicate: unknown, stored: Partial<ApplicationRecord> = {}) {
  const calls: string[] = [];
  const updates: any[] = [];
  const tracker = {
    selected: ref<ApplicationRecord>(),
    loadReferences: async () => { calls.push("references"); },
    prepareCreate: async () => { calls.push("prepare"); return { id: "p", duplicate }; },
    prepareUpdate: async () => { calls.push("prepare"); return { id: "p", duplicate }; },
    executeProposal: async () => { calls.push("execute"); return app("saved", "applied"); },
    reconcile: async (_shown: unknown, changes: object) => ({ ...changes, ...stored }),
    update: async (id: string, changes: unknown) => { updates.push([id, changes]); },
  };
  return { calls, updates, tracker, page: useRecordApplication(tracker as never, () => undefined, () => undefined) };
}
const input = toCreateInput(prefilledApplicationForm({ companyName: "星河科技", roleName: "后端" }));

test("a new application is saved with one press; a second one for the same job is asked about", async () => {
  const { calls, page, tracker } = recording(null);
  page.openCreate({ jdId: "jd-1" });
  await nextTick();
  assert.deepEqual(page.createInitial.value, { jdId: "jd-1" });
  await page.saveNew(input);
  assert.deepEqual(calls, ["references", "prepare", "execute", "references"]);
  assert.equal(page.createOpen.value, false);
  assert.equal(tracker.selected.value?.id, "saved");

  const again = recording({ count: 1 });
  again.page.openCreate();
  await again.page.saveNew(input);
  assert.equal(again.calls.includes("execute"), false);
  assert.equal(again.page.createOpen.value, true);
  await again.page.confirmNew(again.page.createProposal.value!.id);
  assert.equal(again.calls.filter((call) => call === "execute").length, 1);
});

test("a failed save keeps the form open", async () => {
  const { page, tracker } = recording(null);
  tracker.executeProposal = async () => { throw new Error("disk full"); };
  page.openCreate();
  await page.saveNew(input);
  assert.equal(page.createOpen.value, true);
});

test("an offer is stored beside what was changed elsewhere in the meantime", async () => {
  const { page, updates } = recording(null, { contact: "HR 王女士" });
  const target = { ...app("a", "offer"), deliveryMethod: "referral", jdId: "jd-1" } as ApplicationRecord;
  const offer: ApplicationOffer = { ...emptyOffer(), salary: 30_000 };
  page.offerTarget.value = target;
  await page.saveOffer(offer);
  assert.equal(updates[0][0], "a");
  assert.deepEqual([updates[0][1].offer, updates[0][1].contact, updates[0][1].jdId], [offer, "HR 王女士", "jd-1"]);
  assert.equal(page.offerTarget.value, undefined);
});

test("a page that knows when and through whom it was sent fills that in", () => {
  const form = prefilledApplicationForm({ appliedAt: "2026-12-20T02:00:00.000Z", contact: "王女士", referralCode: "A1" });
  const { appliedAt, contact, referralCode } = toCreateInput(form);
  assert.deepEqual([appliedAt, contact, referralCode], ["2026-12-20T02:00:00.000Z", "王女士", "A1"]);
});

test("taking back leaves alone what was changed again in the meantime", async () => {
  const page = statusChanges(app("a", "applied"), app("b", "applied"));
  await page.changeMany([...page.stored.values()], "no_response");
  page.stored.set("a", app("a", "rejected"));
  await page.undo();
  assert.deepEqual([...page.stored.values()].map((item) => item.status), ["rejected", "applied"]);
});

test("a request to record is used once: the next application starts empty", async () => {
  const { tracker } = recording(null);
  const page = useRecordApplication(tracker as never, () => ({ jdId: "jd-1", contact: "HR 王女士" }), () => undefined);
  assert.deepEqual([page.createOpen.value, page.createInitial.value?.contact], [true, "HR 王女士"]);
  page.openCreate();
  assert.equal(page.createInitial.value, undefined);
});
