import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import test from "node:test";

import { applicationRecord, interviewRecord, mountSfc, registerSfc, reminderRecord, settle, stub, type FakeNode } from "./support/tracker-sfc.js";
import { onOpenReply } from "../src/desktop/renderer/src/reply/open-reply.js";

registerSfc(["TodayView", "TodaySection", "TodayNextStep", "TodayInterviews", "TodayResults", "TodayReminders",
  "TodayFollowUps", "TodayJobs", "TodayDeadlines", "TodayWrapUp",
  "TodayDoneBar", "InterviewOutcomeButtons"]);

const HOUR = 3_600_000;
const ago = (hours: number) => new Date(Date.now() - hours * HOUR).toISOString();
const ahead = (hours: number) => ago(-hours);

interface Data {
  applications?: any[]; interviews?: any[]; notes?: any[]; reminders?: any[]; jds?: any[];
  resumes?: any[]; held?: any[]; experiences?: any[]; hasApiKey?: boolean;
}
let data: Data = {};
let calls: string[] = [];
let failing = "";
let reading: Promise<void> = Promise.resolve();
const listeners = new Set<() => void>();

/** Writes land in `data`, so the page shows what the store would hold afterwards. */
function records(kind: "interviews" | "notes" | "reminders") {
  const list = () => (data[kind] ??= []) as any[];
  const pending = new Map<string, () => any>();
  const prepare = (label: string, apply: () => any) => {
    calls.push(`${kind} ${label}`);
    const id = `${kind}-${calls.length}`;
    pending.set(id, apply);
    return Promise.resolve({ id });
  };
  return {
    prepareCreate: ({ applicationId, value }: any) => prepare(`create ${value.noteType} ${value.content}`, () => {
      const item = { id: `new-${list().length}`, applicationId, createdAt: new Date().toISOString(), ...value };
      list().push(item);
      return item;
    }),
    prepareUpdate: ({ id, value }: any) => prepare(`${id} ${value.status}`, () => {
      const index = list().findIndex((item) => item.id === id);
      return list()[index] = { ...list()[index], ...value };
    }),
    prepareDelete: (id: string) => prepare(`delete ${id}`, () => { data[kind] = list().filter((item) => item.id !== id); return { id }; }),
    executeProposal: async (id: string) => {
      if (failing === kind) throw new Error("这条记录刚刚变了");
      return pending.get(id)!();
    },
  };
}
const transitions = new Map<string, any>();
(globalThis as any).window = {
  addEventListener: () => undefined, removeEventListener: () => undefined,
  coolto: {
    applications: {
      list: async () => ({ items: structuredClone(data.applications ?? []), nextCursor: null }),
      get: async (id: string) => structuredClone(data.applications!.find((item) => item.id === id)),
      prepareTransition: async (input: any) => {
        const id = `t${transitions.size}`;
        transitions.set(id, input);
        calls.push(`status ${input.applicationId} ${input.transition.toStatus}${input.transition.correction ? " correction" : ""}`);
        return { id };
      },
      executeProposal: async (id: string) => {
        const { applicationId, transition } = transitions.get(id);
        const item = data.applications!.find((value) => value.id === applicationId);
        item.status = transition.toStatus;
        return item;
      },
    },
    tracker: {
      overview: async () => {
        const records = {
          statusEvents: [], interviews: structuredClone(data.interviews ?? []),
          notes: structuredClone(data.notes ?? []), reminders: structuredClone(data.reminders ?? []),
        };
        await reading;
        return records;
      },
      detail: async (applicationId: string) => ({
        statusEvents: [], notes: [], reminders: [],
        interviews: structuredClone((data.interviews ?? []).filter((item) => item.applicationId === applicationId)),
      }),
      mutedInterviews: async () => [], muteInterview: async ({ interviewId, muted }: any) => { calls.push(`mute ${interviewId} ${muted}`); },
    },
    interviews: records("interviews"), notes: records("notes"), reminders: records("reminders"),
    jobAssets: { get: async () => ({ jds: data.jds ?? [], resumes: data.resumes ?? [{}], deliveryResumeFiles: [] }) },
    aiProvider: { get: async () => ({ hasApiKey: data.hasApiKey ?? true, baseUrl: "https://model.example" }) },
    experiences: { search: async () => ({ items: data.experiences ?? [] }) },
    agentTasks: { heldSubmissions: async () => data.held ?? [] },
    shell: { openExternal: async (url: string) => { calls.push(`open ${url}`); } },
    data: { onChanged: (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); } },
  },
};

const view = (await import(pathToFileURL(`${process.cwd()}/src/desktop/renderer/src/today/TodayView.vue`).href)).default;

async function open(next: Data) {
  data = next;
  calls = [];
  failing = "";
  const events: string[] = [];
  const on = (name: string) => (...values: unknown[]) => { events.push([name, ...values].join(" ")); };
  const page = mountSfc(view, Object.fromEntries(["openApplication", "apply", "findJobs", "myJobs", "importResume",
    "connectModel", "prepareInterview", "pasteNotice"].map((name) => [`on${name[0]!.toUpperCase()}${name.slice(1)}`, on(name)])));
  await settle();
  const button = (text: string): FakeNode => {
    const found = page.root.byTag("button").find((node) => node.text.trim() === text);
    if (!found) throw new Error(`no button ${text} in: ${page.root.text}`);
    return found;
  };
  return {
    ...page, events,
    button, has: (text: string) => page.root.text.includes(text),
    click: async (text: string) => { button(text).props.onClick?.({}); await settle(); },
    next: () => page.root.byClass("today-next")[0]!,
  };
}

const jd = (id: string, over: Record<string, unknown> = {}) => ({
  id, title: id, company: "星河科技", archived: false, createdAt: ago(30), applicationSummary: { total: 0 }, ...over,
});
const over = (hours: number, more: Record<string, unknown> = {}) =>
  interviewRecord("round", { applicationId: "云帆", scheduledAt: ago(hours), updatedAt: ago(200), ...more });

test("a first start shows one next step at a time and no empty sections", async () => {
  const start = async (next: Data) => {
    const page = await open(next);
    await page.click(page.next().byTag("button")[0]!.text.trim());
    page.unmount();
    assert.equal(page.root.byClass("today-section").length, 0);
    return page.events;
  };
  assert.deepEqual(await start({ hasApiKey: false, resumes: [] }), ["connectModel"]);
  assert.deepEqual(await start({ resumes: [] }), ["importResume"]);
  assert.deepEqual(await start({}), ["findJobs"]);
  assert.deepEqual(await start({ resumes: [], experiences: [{}] }), ["findJobs"], "a resume read in the chat is one too");
});

test("the button on top follows what is most pressing", async () => {
  const application = applicationRecord("云帆");
  const start = async (next: Data) => {
    const page = await open(next);
    const text = page.next().text;
    page.next().byTag("button")[0]!.props.onClick({});
    await settle();
    page.unmount();
    return { text, events: [...page.events, ...calls] };
  };
  const link = { locationOrLink: "腾讯会议 https://meeting.tencent.com/dm/abc 密码 1", scheduledAt: ahead(0.5) };
  const live = await start({ applications: [application], interviews: [over(0, link)], hasApiKey: false });
  assert.match(live.text, /云帆的面试：还有 30 分钟/u);
  assert.deepEqual(live.events, ["open https://meeting.tencent.com/dm/abc"]);
  // Without a model there is nobody to prepare with, so the row does not offer it.
  for (const [hasApiKey, offered] of [[false, false], [true, true]] as const) {
    const page = await open({ applications: [application], interviews: [over(0, link)], hasApiKey });
    assert.equal(page.root.byTag("button").some((node) => node.text.trim() === "准备面试"), offered);
    page.unmount();
  }

  const tomorrow = [over(0, { scheduledAt: ahead(24) })];
  assert.deepEqual((await start({ applications: [application], interviews: tomorrow, jds: [jd("前端")] })).events, ["prepareInterview 云帆 round"]);
  const prepared = [{ id: "n", applicationId: "云帆", interviewRoundId: "round", noteType: "interview", content: "x", createdAt: ago(1) }];
  assert.deepEqual((await start({ applications: [application], interviews: tomorrow, notes: prepared, jds: [jd("前端")] })).events, ["apply 前端"]);
});

test("one click notes how an interview went, and one more takes it back", async () => {
  const page = await open({ applications: [applicationRecord("云帆", { status: "applied" })], interviews: [over(5)] });
  await page.click("没通过");
  assert.deepEqual(calls, ["status 云帆 rejected", "interviews round completed"]);
  assert.ok(!page.has("还没记结果"));
  assert.ok(page.has("已记为没通过：云帆 · BE"));
  await page.click("撤销");
  assert.deepEqual(calls.slice(2), ["status 云帆 applied correction", "interviews round scheduled"]);
  assert.ok(page.has("面试结束，还没记结果"));

  calls = [];
  await page.click("通过");
  assert.equal(data.applications![0].status, "interviewing");
  assert.equal(calls.at(-1), "interviews round completed");
  page.unmount();
});

test("still waiting ends the question and changes no status", async () => {
  const page = await open({ applications: [applicationRecord("云帆")], interviews: [over(5)] });
  await page.click("还在等");
  assert.deepEqual(calls, ["interviews round completed"]);
  page.unmount();
});

test("a review is saved with its round, and stays in the field when saving fails", async () => {
  const page = await open({ applications: [applicationRecord("云帆")], interviews: [over(5)] });
  await page.click("写复盘");
  page.root.byTag("textarea")[0]!.type("问了缓存一致性");
  await settle();
  const submit = async () => { page.root.byTag("form")[0]!.props.onSubmit({ preventDefault: () => undefined }); await settle(); };
  failing = "notes";
  await submit();
  assert.ok(page.has("这条记录刚刚变了"));
  assert.equal(page.root.byTag("textarea").length, 1);
  failing = "";
  await submit();
  assert.equal(page.root.byTag("textarea").length, 0);
  assert.deepEqual([data.notes![0].interviewRoundId, data.notes![0].noteType, data.notes![0].content], ["round", "interview", "问了缓存一致性"]);
  assert.ok(page.has("已写复盘"), "the result itself is still asked for");
  page.unmount();
});

test("a due reminder is ticked off or put off", async () => {
  const page = await open({
    applications: [applicationRecord("云帆", { appliedAt: ago(1) })],
    reminders: [reminderRecord("补材料", { applicationId: "云帆", remindAt: ago(2), status: "delivered", deliveredAt: ago(2) })],
  });
  await page.click("推迟 1 小时");
  assert.equal(data.reminders![0].status, "scheduled");
  assert.equal(data.reminders![0].deliveredAt, null);
  assert.ok(Date.parse(data.reminders![0].remindAt) > Date.now() + 0.9 * HOUR);
  await page.click("撤销");
  assert.equal(data.reminders![0].status, "delivered");
  await page.click("完成");
  assert.equal(data.reminders![0].status, "dismissed");
  assert.ok(!page.has("补材料"));
  page.unmount();
});

test("a row stays closed until the page shows what was saved, also when another read overtakes", async () => {
  const page = await open({
    applications: [applicationRecord("云帆", { appliedAt: ago(1) })],
    reminders: [reminderRecord("补材料", { applicationId: "云帆", remindAt: ago(2) })],
  });
  let first = (): void => undefined;
  let second = (): void => undefined;
  reading = new Promise((resolve) => { first = resolve; });
  await page.click("完成");
  reading = new Promise((resolve) => { second = resolve; });
  for (const listener of listeners) listener();
  await new Promise((resolve) => setTimeout(resolve, 350));
  first();
  await settle();
  assert.equal(page.button("完成").props.disabled, true);
  reading = Promise.resolve();
  second();
  await settle();
  assert.ok(!page.has("补材料"));
  page.unmount();
});

test("quiet applications are followed up, noted or let go", async () => {
  const quiet = (id: string, days: number) => applicationRecord(id, { status: "applied", appliedAt: ago(days * 24) });
  const page = await open({ applications: [quiet("云帆", 12), quiet("远山", 40), quiet("晴川", 41)] });
  const replies: unknown[] = [];
  const stop = onOpenReply((request) => replies.push(request));
  await page.click("写一句跟进");
  stop();
  assert.deepEqual(replies, [{ applicationId: "云帆", kind: "follow_up" }]);
  await page.click("已跟进");
  assert.ok(!page.root.byClass("today-section")[0]!.text.includes("云帆"));
  assert.equal(data.notes![0].noteType, "follow_up");
  await page.click("把 30 天以上没动静的 2 个都标为无回应");
  assert.deepEqual(data.applications!.map((item) => item.status), ["applied", "no_response", "no_response"]);
  await page.click("撤销");
  assert.deepEqual(data.applications!.map((item) => item.status), ["applied", "applied", "applied"]);
  page.unmount();
});

test("a job that may already be sent is not offered for sending again", async () => {
  const page = await open({ jds: [jd("前端"), jd("后端")], held: [{ id: "h", jdId: "前端" }] });
  const [jobs] = page.root.byClass("today-section");
  assert.match(jobs!.text, /还没投的岗位1后端/u);
  page.unmount();
});

test("the place of an interview shows where a link leads and keeps the rest", async () => {
  const link = "腾讯会议 https://meeting.tencent.com/dm/abc?token=1 密码 1234";
  const page = await open({ applications: [applicationRecord("云帆")], interviews: [over(0, { scheduledAt: ahead(50), locationOrLink: link })] });
  const [place] = page.root.byClass("today-place");
  assert.equal(place!.text, "腾讯会议 meeting.tencent.com 密码 1234");
  assert.equal(place!.props.title, link);
  page.unmount();
});

test("a review that was not saved is still there when its field opens again", async () => {
  const page = await open({ applications: [applicationRecord("云帆"), applicationRecord("远山")],
    interviews: [over(5), over(6, { id: "other", applicationId: "远山" })] });
  const reviews = () => page.root.byTag("button").filter((node) => node.text === "写复盘");
  const press = async (node: FakeNode) => { node.props.onClick({}); await settle(); };
  await press(reviews()[0]!);
  page.root.byTag("textarea")[0]!.type("问了缓存");
  await settle();
  await press(reviews()[1]!);
  assert.equal(page.root.byTag("textarea")[0]!.value, "");
  await page.click("取消");
  await press(reviews()[0]!);
  assert.equal(page.root.byTag("textarea")[0]!.value, "问了缓存");
  page.root.byTag("form")[0]!.props.onSubmit({ preventDefault: () => undefined });
  await settle();
  await page.click("再写一条复盘");
  assert.equal(page.root.byTag("textarea")[0]!.value, "", "a saved one is not offered again");
  page.unmount();
});

test("the user decides how many quiet days are worth asking about", async () => {
  const page = await open({ applications: [applicationRecord("云帆", { status: "applied", appliedAt: ago(12 * 24) })] });
  await page.click("多久算没动静");
  const [applied] = page.root.byTag("input");
  applied!.props.onChange({ target: { value: "20" } });
  await settle();
  assert.ok(!page.has("云帆"));
  await page.click("多久算没动静");
  assert.equal(page.root.byTag("input").length, 0);
  await page.click("多久算没动静");
  assert.equal(page.root.byTag("input").length, 3, "without a row left the days can still be changed");
  page.root.byTag("input")[0]!.props.onChange({ target: { value: "0" } });
  await settle();
  assert.ok(page.has("云帆"), "a number that makes no sense brings the usual ten days back");
  page.unmount();
});

test("reminders of one interview are switched off next to it", async () => {
  const page = await open({ applications: [applicationRecord("云帆")], interviews: [over(0, { scheduledAt: ahead(50), locationOrLink: "腾讯会议 123-456-789" })] });
  page.button("复制会议号 123456789");
  page.root.find((node) => node.props["aria-label"] === "面试前提醒我")[0]!.props.onClick();
  await settle();
  assert.deepEqual(calls, ["mute round true"]);
  page.unmount();
});

test("the page shows what changed elsewhere, and submissions to check", async () => {
  const page = await open({ applications: [applicationRecord("云帆", { appliedAt: ago(1) })], held: [{ id: "h" }] });
  assert.match(page.next().text, /有 1 个投递要你核对/u);
  assert.ok(stub("HeldSubmissions").api);
  // The one that waited is answered in its own list, which no other part of the app hears about.
  data.held = [];
  stub("HeldSubmissions").onCount(0);
  await settle();
  assert.doesNotMatch(page.next().text, /核对/u);
  data.jds = [jd("后端", { delivery: { deadline: new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10) } })];
  for (const listener of listeners) listener();
  await new Promise((resolve) => setTimeout(resolve, 350));
  await settle();
  assert.ok(page.has("今天截止投递"));
  page.unmount();
  assert.equal(listeners.size, 0);
});

test("an interview later today is the headline, above old results and the setup steps", async () => {
  const later = new Date();
  later.setHours(23, 59, 0, 0);
  // Too close to midnight there is no "later today" to speak of.
  if (later.getTime() - Date.now() < 2 * HOUR) return;
  const page = await open({
    hasApiKey: false,
    applications: [applicationRecord("云帆", { companyName: "云帆网络", status: "interviewing" })],
    interviews: [over(30), interviewRecord("tonight", { applicationId: "云帆", roundNumber: 2,
      scheduledAt: later.toISOString(), updatedAt: ago(200) })],
  });
  assert.match(page.next().text, /云帆网络的面试/u);
  page.unmount();
});

test("an offer to answer by tomorrow stands above the results and the follow-ups", async () => {
  const tomorrow = new Date(Date.now() + 24 * HOUR).toLocaleDateString("sv-SE");
  const page = await open({
    applications: [
      applicationRecord("云帆", { companyName: "云帆网络", status: "interviewing" }),
      applicationRecord("星河", { companyName: "星河科技", status: "offer",
        offer: { decision: "pending", replyBy: tomorrow } }),
    ],
    interviews: [over(30)],
  });
  assert.match(page.next().text, /星河科技的 Offer/u);
  const text = page.root.text;
  assert.ok(text.indexOf("快到截止日期") < text.indexOf("面试结束，还没记结果"));
  page.unmount();
});

test("after a round is passed, the next one can be written down from there", async () => {
  const page = await open({
    applications: [applicationRecord("云帆", { companyName: "云帆网络", status: "interviewing" })],
    interviews: [over(30)],
  });
  await page.click("通过");
  await page.click("记下一轮");
  // With the round that ended, so the details open at the schedule, where the next one is added.
  assert.ok(page.events.some((event) => event.startsWith("openApplication 云帆 ")));
  page.unmount();
});

test("an unprepared interview of tomorrow stands above old results, and a test is named as a test", async () => {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(12, 0, 0, 0);
  const page = await open({
    applications: [applicationRecord("云帆", { companyName: "云帆网络", status: "interviewing" })],
    interviews: [over(30), interviewRecord("test", { applicationId: "云帆", roundNumber: 2, interviewType: "assessment",
      scheduledAt: tomorrow.toISOString(), updatedAt: ago(200) })],
  });
  assert.match(page.next().text, /准备云帆网络的笔试/u);
  assert.ok(page.has("准备笔试"));
  page.unmount();
});

// After an offer was accepted the top of the page said there was nothing to do, above the list of what was left.
test("what an accepted offer leaves open is the next step, not looking for more jobs", async () => {
  const { nextStep } = await import("../src/desktop/renderer/src/today/today-next-step.js" as string);
  const agenda = { interviews: [], results: [], reminders: [], deadlines: [], jobs: [{ id: "j", title: "BE" }], followUps: [],
    wrapUp: { accepted: { companyName: "蓝湖" }, offers: [{ id: "a" }], interviews: [] } };
  const step = nextStep(agenda, { aiReady: true, hasResume: true, hasJobs: true, hasApplications: true }, 0, Date.now());
  assert.equal(step.title, "已接受 蓝湖 的 Offer");
  assert.equal(step.detail, "还有 1 项没收尾。");
  assert.deepEqual(step.action, { kind: "section", section: "wrapUp" });
});

// Without a model the top of the page kept asking to connect one, over an interview two days away.
test("somebody tracking applications without a model is told about the interview, not about setup", async () => {
  const page = await open({
    hasApiKey: false, resumes: [],
    applications: [applicationRecord("云帆", { companyName: "云帆网络", status: "interviewing" })],
    interviews: [over(0, { scheduledAt: ahead(46) })],
  });
  assert.match(page.next().text, /云帆网络的面试：[^：]*(天|周|月)/u);
  await page.click("查看面试");
  assert.deepEqual(page.events, ["openApplication 云帆 round"]);
  page.unmount();
});

test("asking to see a batch of imported applications shows every one of them", async () => {
  const applications = Array.from({ length: 9 }, (_, at) => applicationRecord(`旧公司${at}`, { status: "applied", appliedAt: ago(40 * 24) }));
  const page = await open({ applications });
  assert.ok(!page.has("旧公司8"));
  await page.click("点开看看");
  assert.ok(applications.every((item) => page.has(item.id)));
  await page.click("收起");
  assert.ok(!page.has("旧公司8"));
  page.unmount();
});
