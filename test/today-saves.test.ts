import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import test from "node:test";

import type { UserServices } from "../src/desktop/main/user-services.js";
import { noop, openStore } from "./support/tracker-real-store.js";
import { mountSfc, registerSfc, settle, type FakeNode } from "./support/tracker-sfc.js";

/** The page of today over the real IPC handlers, services and store. */
registerSfc(["TodayView", "TodaySection", "TodayNextStep", "TodayInterviews", "TodayResults", "TodayReminders",
  "TodayFollowUps", "TodayJobs", "HeldSubmissions"]);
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
    applications: { list: call("applications:list"), prepareTransition: call("applications:prepare-transition"), executeProposal: call("applications:execute-proposal") },
    tracker: { overview: call("tracker:overview"), mutedInterviews: call("tracker:muted-interviews"), muteInterview: call("tracker:mute-interview") },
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
  for (const [button, status] of [["没通过", "rejected"], ["进入下一轮", "interviewing"], ["还在等", "applied"]] as const) {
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
  await page.click("进入下一轮");
  assert.ok(page.has("已进入下一轮"));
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
