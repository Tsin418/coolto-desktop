import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import test from "node:test";

import type { UserServices } from "../src/desktop/main/user-services.js";
import { noop, openStore } from "./support/tracker-real-store.js";
import { mountSfc, registerSfc, settle, type FakeNode } from "./support/tracker-sfc.js";

/** The page of today over the real IPC handlers, services and store. */
registerSfc(["TodayView", "TodaySection", "TodayNextStep", "TodayInterviews", "TodayResults", "TodayReminders",
  "TodayFollowUps", "TodayJobs", "HeldSubmissions",
  "TodayDeadlines", "TodayWrapUp", "TodayDoneBar", "InterviewOutcomeButtons"]);
const main = "../src/desktop/main/";
const { ApplicationSyncStore } = await import(`${main}application-library/application-sync-store.js`);
const { ApplicationProposalService } = await import(`${main}application-library/application-proposal-service.js`);
const { registerApplicationIpc } = await import(`${main}application-library/application-ipc.js`);
const { InterviewSyncStore } = await import(`${main}tracker/interview-sync-store.js`);
const { NoteSyncStore } = await import(`${main}tracker/note-sync-store.js`);
const { ReminderSyncStore } = await import(`${main}tracker/reminder-sync-store.js`);
const { InterviewProposalService } = await import(`${main}tracker/interview-proposal-service.js`);
const { NoteProposalService } = await import(`${main}tracker/note-proposal-service.js`);
const { ReminderProposalService } = await import(`${main}tracker/reminder-proposal-service.js`);
const { StatusEventReader } = await import(`${main}tracker/status-event-reader.js`);
const { ApplicationTrackerDetailService } = await import(`${main}tracker/application-tracker-detail-service.js`);
const { registerTrackerChildIpc } = await import(`${main}tracker/tracker-ipc.js`);

const HOUR = 3_600_000;
const DAY = 24;
const at = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();

let held: Array<Record<string, string>> = [];
let invoke: (channel: string, ...values: unknown[]) => Promise<any> = async () => undefined;
const call = (channel: string) => (...values: unknown[]) => invoke(channel, ...values);
const records = (name: string) => ({
  prepareCreate: call(`${name}:prepare-create`), prepareUpdate: call(`${name}:prepare-update`),
  prepareDelete: call(`${name}:prepare-delete`), executeProposal: call(`${name}:execute-proposal`),
});
(globalThis as any).window = {
  addEventListener: noop, removeEventListener: noop,
  coolto: {
    applications: { list: call("applications:list"), get: call("applications:get"), prepareUpdate: call("applications:prepare-update"), prepareTransition: call("applications:prepare-transition"), executeProposal: call("applications:execute-proposal") },
    tracker: { overview: call("tracker:overview"), detail: call("tracker:detail"), mutedInterviews: call("tracker:muted-interviews"), muteInterview: call("tracker:mute-interview") },
    interviews: records("interviews"), notes: records("notes"), reminders: records("reminders"),
    jobAssets: { get: async () => ({ resumes: [{}], deliveryResumeFiles: [], jds: [
      { id: "jd", title: "算法", company: "晴川", archived: false, createdAt: at(-DAY), applicationSummary: { total: 0 } },
    ] }) },
    aiProvider: { get: async () => ({ hasApiKey: true, baseUrl: "https://model.example" }) },
    experiences: { search: async () => ({ items: [] }) }, agentTasks: {
      heldSubmissions: async () => structuredClone(held),
      resolveSubmission: async (id: string) => { held = held.filter((item) => item.id !== id); return { applicationId: null }; },
    },
    data: { onChanged: () => noop },
  },
};
const view = (await import(pathToFileURL(`${process.cwd()}/src/desktop/renderer/src/today/TodayView.vue`).href)).default;

async function setup() {
  const store = await openStore();
  const applications = new ApplicationSyncStore(store, noop);
  const interviews = new InterviewSyncStore(store, noop);
  const notes = new NoteSyncStore(store, noop);
  const reminders = new ReminderSyncStore(store, noop);
  const handlers = new Map<string, (event: null, ...values: unknown[]) => Promise<unknown>>();
  const ipc = { handle: (channel: string, handler: never) => handlers.set(channel, handler) } as never;
  const proposals = new ApplicationProposalService(store, applications);
  registerApplicationIpc(ipc, async () => applications, async () => proposals);
  const services = {
    trackerDetail: new ApplicationTrackerDetailService(new StatusEventReader(store), interviews, notes, reminders, store),
    interviewProposals: new InterviewProposalService(interviews), noteProposals: new NoteProposalService(notes),
    reminderProposals: new ReminderProposalService(reminders),
  } as unknown as UserServices;
  registerTrackerChildIpc(ipc, async () => services);
  /** Answers true for the calls that should fail. */
  const app = { fails: (_channel: string): boolean => false };
  invoke = async (channel, ...values) => {
    if (app.fails(channel)) throw new Error("没有写入");
    return structuredClone(await handlers.get(channel)!(null, ...structuredClone(values)));
  };
  return {
    app, applications, interviews, reminders, store,
    apply: async (companyName: string, hoursAgo: number, ...steps: string[]): Promise<string> => {
      const { id } = await applications.createApplication({ companyName, roleName: "前端", deliveryMethod: "manual", appliedAt: at(-hoursAgo) });
      for (const toStatus of steps) await applications.transitionApplication(id, { toStatus, occurredAt: at(1 - hoursAgo) });
      return id;
    },
    interview: (applicationId: string, hours: number) => interviews.create(applicationId, {
      roundNumber: 1, interviewType: "video", scheduledAt: at(hours), timezone: "Asia/Shanghai", durationMinutes: 60, status: "scheduled",
    }),
    statuses: async (): Promise<string[]> => (await applications.listApplications({})).items
      .map((item: { companyName: string; status: string }) => `${item.companyName} ${item.status}`).sort(),
  };
}

async function until(holds: () => boolean): Promise<void> {
  for (let round = 0; round < 500 && !holds(); round += 1) await settle(1);
  await settle();
}

async function open() {
  const page = mountSfc(view);
  const shows = (name: string) => () => page.root.byClass(name).length > 0;
  await until(shows("today-next"));
  const buttons = (text: string): FakeNode[] => page.root.byTag("button").filter((node) => node.text.trim() === text);
  return {
    ...page, buttons, has: (text: string) => page.root.text.includes(text),
    /** The bar with the outcome leaves when a button is pressed and comes back once it is saved. */
    click: async (text: string) => { buttons(text)[0]!.props.onClick({}); await settle(1); await until(shows("today-done")); },
  };
}

test("every button saves, and 撤销 brings back what was there", async () => {
  const world = await setup();
  const id = await world.apply("云帆", DAY);
  const interview = await world.interview(id, -5);
  const reminder = await world.reminders.create(id, { title: "补材料", remindAt: at(-1), status: "scheduled" });
  await world.reminders.markDelivered(reminder.id, at(-0.9));
  const before = await world.reminders.get(reminder.id);
  const page = await open();
  for (const [button, status] of [["没通过", "rejected"], ["通过", "interviewing"], ["还在等", "applied"]] as const) {
    await page.click(button);
    assert.deepEqual([await world.statuses(), (await world.interviews.get(interview.id)).status], [[`云帆 ${status}`], "completed"], button);
    await page.click("撤销");
    assert.deepEqual([await world.statuses(), (await world.interviews.get(interview.id)).status], [["云帆 applied"], "scheduled"], button);
  }
  for (const button of ["完成", "推迟 1 小时", "明天再说"]) {
    await page.click(button);
    assert.notDeepEqual((await world.reminders.get(reminder.id)).status, "delivered", button);
    await page.click("撤销");
    const { updatedAt: _changed, entityVersion: _version, ...after } = await world.reminders.get(reminder.id);
    assert.deepEqual(after, Object.fromEntries(Object.entries(before).filter(([key]) => key in after)), button);
  }
  page.unmount();
  world.store.close();
});

test("going on to the next round is news: the application is not called silent right after", async () => {
  const world = await setup();
  await world.interview(await world.apply("云帆", 30 * DAY, "screening", "interviewing"), -6 * DAY);
  const page = await open();
  await page.click("通过");
  assert.ok(page.has("已记为通过"));
  assert.ok(!page.has("该跟进的投递"), page.root.text);
  page.unmount();
  world.store.close();
});

test("a result that is saved only half is taken back, so that it can be pressed again", async () => {
  const world = await setup();
  await world.interview(await world.apply("云帆", DAY), -5);
  const page = await open();
  world.app.fails = (channel) => channel === "interviews:execute-proposal";
  await page.click("没通过");
  assert.ok(page.has("没有写入"));
  assert.deepEqual(await world.statuses(), ["云帆 applied"]);
  world.app.fails = () => false;
  await page.click("没通过");
  assert.deepEqual(await world.statuses(), ["云帆 rejected"]);
  page.unmount();
  world.store.close();
});

test("one application that cannot be given up does not stop the others, and those can be taken back", async () => {
  const world = await setup();
  for (const name of ["a", "b", "c"]) await world.apply(name, 50 * DAY);
  const page = await open();
  let left = 2;
  world.app.fails = (channel) => channel === "applications:execute-proposal" && --left === 0;
  await page.click("把 30 天以上没动静的 3 个都标为无回应");
  assert.equal((await world.statuses()).filter((item) => item.endsWith("no_response")).length, 2);
  assert.ok(page.has("已把 2 个投递标为无回应，还有 1 个没有保存，请再试一次"), page.root.text);
  await page.click("撤销");
  assert.deepEqual(await world.statuses(), ["a applied", "b applied", "c applied"]);
  page.unmount();
  world.store.close();
});

test("撤销 leaves an application alone that an invitation moved on in the meantime", async () => {
  const world = await setup();
  const [invited] = [await world.apply("a", 50 * DAY), await world.apply("b", 50 * DAY)];
  const round = await world.apply("c", DAY);
  await world.interview(round, -5);
  const page = await open();
  await page.click("把 30 天以上没动静的 2 个都标为无回应");
  await world.applications.transitionApplication(invited!, { toStatus: "interviewing" });
  await page.click("撤销");
  assert.deepEqual(await world.statuses(), ["a interviewing", "b applied", "c applied"]);

  await page.click("没通过");
  await world.applications.transitionApplication(round, { toStatus: "offer", correction: true });
  await page.click("撤销");
  assert.deepEqual(await world.statuses(), ["a interviewing", "b applied", "c offer"]);
  page.unmount();
  world.store.close();
});

test("quick clicks on several rows are all saved, a second one on the same row is not", async () => {
  const world = await setup();
  const id = await world.apply("云帆", DAY);
  for (const title of ["一", "二", "三"]) await world.reminders.create(id, { title, remindAt: at(-1), status: "scheduled" });
  const page = await open();
  const buttons = page.buttons("完成");
  for (const button of [...buttons, buttons[0]!]) button.props.onClick({});
  await until(() => !page.has("云帆"));
  assert.deepEqual((await world.reminders.list()).map((item: { status: string }) => item.status), ["dismissed", "dismissed", "dismissed"]);
  assert.ok(!page.has("没有保存"));
  page.unmount();
  world.store.close();
});

test("answering a submission that waits for it changes the step on top, and offers its job again", async () => {
  const world = await setup();
  held = [{ id: "s", jdId: "jd", company: "晴川", role: "算法", resumeTitle: "简历", targetUrl: "https://jobs.example", tabId: "t", startedAt: at(-1), state: "site_unclear" }];
  const page = await open();
  const top = () => page.root.byClass("today-next")[0]!.text;
  assert.match(top(), /有 1 个投递要你核对/u);
  assert.ok(!page.has("还没投的岗位"));
  page.buttons("标记为未投递")[0]!.props.onClick({});
  await settle();
  page.buttons("确认未投递")[0]!.props.onClick({});
  await until(() => page.has("还没投的岗位"));
  assert.match(top(), /先投「晴川 · 算法」/u);
  page.unmount();
  world.store.close();
});

test("putting off a reminder names the time it comes back at", async () => {
  const world = await setup();
  const tonight = new Date().setHours(23, 59, 0, 0);
  await world.reminders.create(await world.apply("云帆", DAY), { title: "晚上的", remindAt: new Date(tonight).toISOString(), status: "scheduled" });
  const page = await open();
  await page.click("推迟 1 小时");
  assert.equal((await world.reminders.list())[0].remindAt, new Date(tonight + HOUR).toISOString());
  assert.ok(page.has("下次提醒：明天 00:59"), page.root.text);
  page.unmount();
  world.store.close();
});

test("wrapping up after an accepted offer says what was not changed, and 撤销 puts everything back as it was", async () => {
  const world = await setup();
  const rounds: string[] = [];
  const others: string[] = [];
  for (const name of ["乙", "丙"]) {
    others.push(await world.apply(name, 20 * DAY, "screening", "interviewing"));
    rounds.push((await world.interview(others.at(-1)!, 3 * DAY)).id);
  }
  const offered = await world.apply("丁", 20 * DAY, "screening", "interviewing", "offer");
  const appliedAt = (await world.applications.getApplication(offered)).appliedAt;
  const accepted = await world.apply("甲", 25 * DAY, "screening", "interviewing", "offer");
  const proposals = await invoke("applications:prepare-update", { applicationId: accepted, changes: {
    jdId: null, resumeId: null, companyName: "甲", roleName: "前端", deliveryMethod: "manual", targetUrl: null,
    appliedAt: at(-25 * DAY), pendingConfirmation: false, companyBusiness: null, roleSummary: null,
    companyCulture: null, rejectionReason: null,
    offer: { salary: null, salaryPeriod: "month", currency: "CNY", salaryMonths: null, city: null, replyBy: null,
      totalPackage: null, bonus: null, startDate: null, note: null, decision: "accepted" },
  } });
  await invoke("applications:execute-proposal", proposals.id);
  const reminder = await world.reminders.create(others[0]!, {
    interviewRoundId: rounds[0]!, title: "带作品集", remindAt: at(2 * DAY), status: "scheduled",
  });
  const page = await open();
  let left = 2;
  world.app.fails = (channel) => channel === "interviews:execute-proposal" && --left === 0;

  await page.click("全部收尾 3 项");
  assert.match(page.root.text, /已处理 2 项；这些没有改成：(乙|丙) · 前端。原因：没有写入/u);
  const canceled = async () => (await Promise.all(rounds.map((id) => world.interviews.get(id))))
    .filter((item: { status: string }) => item.status === "canceled").length;
  assert.equal(await canceled(), 1);
  world.app.fails = () => false;
  await page.click("撤销");
  assert.equal(await canceled(), 0);
  assert.equal((await world.reminders.get(reminder.id)).status, "scheduled");
  const back = await world.applications.getApplication(offered);
  assert.deepEqual([back.offer ?? null, back.appliedAt], [null, appliedAt]);
  page.unmount();
  world.store.close();
});

test("an undo that fails half way keeps what is left of it", async () => {
  const world = await setup();
  for (const name of ["a", "b"]) await world.apply(name, 50 * DAY);
  const page = await open();
  await page.click("把 30 天以上没动静的 2 个都标为无回应");
  let left = 1;
  world.app.fails = (channel) => channel === "applications:execute-proposal" && left-- === 1;
  await page.click("撤销");
  assert.ok(page.has("还有 1 项没有撤销"), page.root.text);
  world.app.fails = () => false;
  await page.click("撤销");
  await until(() => page.has("已撤销"));
  assert.deepEqual(await world.statuses(), ["a applied", "b applied"]);
  page.unmount();
  world.store.close();
});

test("ticked follow-ups are noted together and taken back together", async () => {
  const world = await setup();
  for (const name of ["a", "b", "c"]) await world.apply(name, 20 * DAY);
  const page = await open();
  for (const box of page.root.byTag("input").filter((node) => node.props.type === "checkbox").slice(0, 2)) {
    box.props.onChange({});
  }
  await settle();
  await page.click("把选中的 2 个记为已跟进");
  const notes = async () => (await invoke("tracker:overview")).notes.length;
  assert.equal(await notes(), 2);
  await page.click("撤销");
  assert.equal(await notes(), 0);
  page.unmount();
  world.store.close();
});

test("an interview that did not take place is called off with its reason, and 撤销 removes both", async () => {
  const world = await setup();
  const id = await world.apply("云帆", DAY, "screening", "interviewing");
  const interview = await world.interview(id, -5);
  const page = await open();
  page.buttons("没面成")[0]!.props.onClick({});
  await settle();
  await page.click("对方没来");
  const notes = async () => (await invoke("tracker:overview")).notes.map((item: { content: string }) => item.content);
  assert.deepEqual([(await world.interviews.get(interview.id)).status, await notes()], ["canceled", ["没面成：对方没来"]]);
  await page.click("撤销");
  assert.deepEqual([(await world.interviews.get(interview.id)).status, await notes()], ["scheduled", []]);
  page.unmount();
  world.store.close();
});

test("calling an interview off and 撤销 leave every record of the tracker as it was, field by field", async () => {
  const world = await setup();
  const id = await world.apply("云帆", DAY, "screening", "interviewing");
  const interview = await world.interview(id, -5);
  const elsewhere = await world.apply("晴川", DAY, "screening", "interviewing");
  const other = await world.interview(elsewhere, 50);
  for (const [title, interviewRoundId, more] of [
    ["到场", interview.id, { status: "scheduled" }], ["已提醒", interview.id, { status: "delivered", deliveredAt: at(-6) }],
    ["自己取消的", interview.id, { status: "canceled" }], ["提醒过又取消的", interview.id, { status: "canceled", deliveredAt: at(-6) }],
    ["不用再提的", interview.id, { status: "dismissed", deliveredAt: at(-6) }], ["另一场", other.id, { status: "scheduled" }],
    ["寄材料", interview.id, { status: "scheduled", dueAt: at(30) }],
  ] as const) await world.reminders.create(interviewRoundId === other.id ? elsewhere : id, { title, interviewRoundId, remindAt: at(-7), ...more });
  const dump = () => Object.fromEntries((["application", "application_status_event", "interview_round", "reminder", "application_note"] as const)
    .flatMap((kind) => world.store.listEntities(kind)).filter((item) => item.operation !== "delete")
    .map(({ entityId, payload: { updatedAt: _changed, ...payload } }) => [entityId, payload]));
  const before = dump();
  const page = await open();
  page.buttons("没面成")[0]!.props.onClick({});
  await settle();
  await page.click("对方没来");
  assert.notDeepEqual(dump(), before);
  await page.click("撤销");
  await until(() => page.has("已撤销"));
  assert.deepEqual(dump(), before);
  page.unmount();
  world.store.close();
});

test("the details of an application answer for a round with the same code", async () => {
  const world = await setup();
  const id = await world.apply("云帆", 90 * DAY, "screening", "interviewing");
  // Too old to be asked about on the page of today, and still open in the details.
  const interview = await world.interview(id, -60 * DAY);
  const application = await world.applications.getApplication(id);
  const { defineComponent, h } = await import("vue");
  const { provideInterviewOutcomes, useInterviewOutcomes } =
    await import(new URL("../src/desktop/renderer/src/tracker/interview-outcomes.ts", import.meta.url).href);
  let outcomes: any;
  let reloads = 0;
  const Item = defineComponent({ setup: () => { outcomes = useInterviewOutcomes(); return () => h("p"); } });
  const view = mountSfc(defineComponent({ setup: () => {
    provideInterviewOutcomes({ application: () => application, interviews: () => [interview],
      reload: async () => { reloads += 1; }, next: noop });
    return () => h(Item);
  } }));
  assert.equal(outcomes.asks(interview), true);
  outcomes.finish(interview, "rejected");
  await until(() => Boolean(outcomes.done.value) && reloads > 0);
  assert.deepEqual([await world.statuses(), (await world.interviews.get(interview.id)).status], [["云帆 rejected"], "completed"]);
  await outcomes.undo();
  assert.deepEqual([await world.statuses(), (await world.interviews.get(interview.id)).status], [["云帆 interviewing"], "scheduled"]);
  view.unmount();
  world.store.close();
});

const offerOf = (over: Record<string, unknown> = {}) => ({
  salary: null, salaryPeriod: "month", currency: "CNY", salaryMonths: null, city: null, replyBy: null,
  totalPackage: null, bonus: null, startDate: null, note: null, decision: "pending", ...over,
});

/** The offer as the offer dialog saves it: its fields only, and no time of the answer. */
async function saveTerms(applications: any, id: string, offer: Record<string, unknown>): Promise<void> {
  const now = await applications.getApplication(id);
  const proposal = await invoke("applications:prepare-update", { applicationId: id, changes: {
    jdId: now.jdId, resumeId: now.resumeId, companyName: now.companyName, roleName: now.roleName,
    deliveryMethod: now.deliveryMethod, targetUrl: now.targetUrl, appliedAt: now.appliedAt,
    pendingConfirmation: now.pendingConfirmation, companyBusiness: now.companyBusiness, roleSummary: now.roleSummary,
    companyCulture: now.companyCulture, rejectionReason: now.rejectionReason, offer,
  } });
  await invoke("applications:execute-proposal", proposal.id);
}

const writes = await import(pathToFileURL(`${process.cwd()}/src/desktop/renderer/src/today/today-writes.ts`).href);

test("answering an offer from today keeps the referral, the code, the daily pay and the rest of the record", async () => {
  const world = await setup();
  const { id } = await world.applications.createApplication({
    companyName: "丁", roleName: "前端", deliveryMethod: "referral", appliedAt: at(-DAY), contact: "王工",
    referralCode: "NT-7", targetUrl: "https://jobs.example/1", companyBusiness: "地图", dedupeKey: "k", source: "browser",
  });
  await saveTerms(world.applications, id, offerOf({ salary: 400, salaryPeriod: "day", replyBy: "2027-01-05" }));
  const kept = ({ updatedAt: _u, entityVersion: _e, offer: _o, ...rest }: any) => rest;
  const before = await world.applications.getApplication(id);
  const offer = await writes.saveOfferDecision(id, "declined");
  const declined = await world.applications.getApplication(id);
  assert.deepEqual(kept(declined), kept(before));
  assert.deepEqual([declined.offer.salary, declined.offer.salaryPeriod, declined.offer.replyBy], [400, "day", "2027-01-05"]);
  assert.ok(declined.offer.decidedAt);
  // Kept beside the offer: a build without the field refuses an offer that has it, and hides the application.
  assert.equal((world.store.getEntity("application", id)!.payload.offer as Record<string, unknown>).decidedAt, undefined);
  await writes.restoreOffer(id, offer, "declined");
  const back = await world.applications.getApplication(id);
  assert.deepEqual([kept(back), back.offer], [kept(before), before.offer]);
  world.store.close();
});

test("the time an offer was accepted stays when pay is added later, so a newer application is not wrapped up", async () => {
  const world = await setup();
  const accepted = await world.apply("甲", 25 * DAY, "screening", "interviewing", "offer");
  await saveTerms(world.applications, accepted, offerOf({ decision: "accepted" }));
  const decidedAt = (await world.applications.getApplication(accepted)).offer.decidedAt;
  assert.ok(decidedAt);
  await new Promise((resolve) => { setTimeout(resolve, 20); });
  const newer = await world.apply("新公司", 0, "screening", "interviewing");
  await world.interview(newer, 3 * DAY);
  await saveTerms(world.applications, accepted, offerOf({ decision: "accepted", salary: 20_000 }));
  const later = await world.applications.getApplication(accepted);
  assert.equal(later.offer.decidedAt, decidedAt);
  assert.ok(later.updatedAt > decidedAt);
  const page = await open();
  assert.ok(!page.has("这些还没收尾"), page.root.text);
  page.unmount();
  world.store.close();
});

test("an offer accepted before times were noted takes its last save, and keeps it from then on", async () => {
  const world = await setup();
  const id = await world.apply("甲", 25 * DAY, "screening", "interviewing", "offer");
  const entity = world.store.getEntity("application", id)!;
  const old = { ...entity.payload, offer: offerOf({ decision: "accepted" }) };
  world.store.enqueue({
    operationId: crypto.randomUUID(), entityType: "application", entityId: id, action: "update",
    expectedVersion: entity.entityVersion, payload: old, localPayload: old, createdAt: at(0),
  });
  const before = await world.applications.getApplication(id);
  assert.equal(before.offer.decidedAt, undefined);
  await new Promise((resolve) => { setTimeout(resolve, 20); });
  await saveTerms(world.applications, id, offerOf({ decision: "accepted", salary: 18_000 }));
  assert.equal((await world.applications.getApplication(id)).offer.decidedAt, before.updatedAt);
  world.store.close();
});

test("a folded list of what to wrap up is shown first and only then closed", async () => {
  const world = await setup();
  await saveTerms(world.applications,
    await world.apply("甲", 25 * DAY, "screening", "interviewing", "offer"), offerOf({ decision: "accepted" }));
  const rounds: string[] = [];
  for (const [index, name] of ["b", "c", "d", "e", "f"].entries()) {
    const id = await world.apply(name, 20 * DAY, "screening", "interviewing");
    // Applied before the offer was accepted, whatever the clock of this run says.
    rounds.push((await world.interview(id, (index + 2) * DAY)).id);
  }
  const page = await open();
  const canceled = async () => (await Promise.all(rounds.map((id) => world.interviews.get(id))))
    .filter((item: { status: string }) => item.status === "canceled").length;
  const rows = () => page.buttons("取消这场面试").length;
  assert.equal(rows(), 3);
  page.buttons("全部收尾 5 项")[0]!.props.onClick({ detail: 1 });
  await settle();
  assert.deepEqual([rows(), await canceled()], [5, 0]);
  assert.ok(page.has("名单已全部列出，共 5 项"));
  // The rest of a double click closes nothing.
  page.buttons("确认收尾 5 项")[0]!.props.onClick({ detail: 2 });
  await settle();
  assert.equal(await canceled(), 0);
  // Folding the list again takes the question back.
  page.buttons("收起")[0]!.props.onClick({});
  await settle();
  assert.equal(page.buttons("确认收尾 5 项").length, 0);
  page.buttons("全部收尾 5 项")[0]!.props.onClick({ detail: 1 });
  await settle();
  page.buttons("确认收尾 5 项")[0]!.props.onClick({ detail: 0 });
  await until(() => page.has("记得告诉对方你的决定"));
  assert.equal(await canceled(), 5);
  page.unmount();
  world.store.close();
});

test("a reminder for the offer that was not saved leaves \"passed\" there to be taken back", async () => {
  const world = await setup();
  const id = await world.apply("云帆", DAY);
  await world.interview(id, -5);
  const page = await open();
  await page.click("通过");
  world.app.fails = (channel) => channel === "reminders:prepare-create";
  await page.click("等 Offer，7 天后提醒我");
  await until(() => page.has("没有写入"));
  // Closing the message brings back the bar with its 撤销.
  page.root.byTag("button").find((button) => button.props["aria-label"] === "关闭")!.props.onClick({});
  await settle();
  await page.click("撤销");
  assert.deepEqual(await world.statuses(), ["云帆 applied"]);
  page.unmount();
  world.store.close();
});

test("after a pass, waiting for the offer leaves a reminder that can be taken back", async () => {
  const world = await setup();
  const id = await world.apply("云帆", DAY);
  await world.interview(id, -5);
  const page = await open();
  await page.click("通过");
  await page.click("等 Offer，7 天后提醒我");
  await until(() => page.has("已记为通过，7 天后提醒你问结果。撤销会一起撤回"));
  const [reminder] = await world.reminders.list(id);
  assert.equal(reminder.title, "问一下 Offer 的结果");
  assert.equal(Math.round((Date.parse(reminder.remindAt) - Date.now()) / (DAY * HOUR)), 7);
  await page.click("撤销");
  // Both steps: the reminder, and "passed" itself.
  assert.deepEqual(await world.reminders.list(id), []);
  assert.deepEqual((await world.interviews.list(id)).map((item: { status: string }) => item.status), ["scheduled"]);
  assert.deepEqual(await world.statuses(), ["云帆 applied"]);
  page.unmount();
  world.store.close();
});
