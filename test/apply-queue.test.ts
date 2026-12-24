import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test, { beforeEach } from "node:test";

const shared = new URL("../src/desktop/shared/", import.meta.url);
registerHooks({
  resolve: (specifier, context, next) => next(specifier.startsWith("@desktop/")
    ? new URL(`${specifier.slice("@desktop/".length)}.ts`, shared).href : specifier, context),
});

let jds: any[] = [];
let profile: any = {};
(globalThis as any).window = { coolto: { jobAssets: { get: async () => ({ jds: structuredClone(jds), resumes: [], deliveryResumeFiles: [] }) },
  profile: { get: async () => profile } } };
const load = (name: string) => import(new URL(`../src/desktop/renderer/src/${name}`, import.meta.url).href);
const { rankJobs, jobDirection, NO_DIRECTION } = await load("apply/apply-priority.ts");
const { carriedResume, keptCarried, nextWay } = await load("apply/apply-carry.ts");
const { chosenResume } = await load("apply/apply-resume-options.ts");
const { useApplyQueue } = await load("app/use-apply-queue.ts");
const { useApplyPanel } = await load("app/use-apply-panel.ts");

const job = (id: string, over: Record<string, unknown> = {}) => ({
  id, title: "行政专员", company: id, targetRole: null, location: "北京", rawText: "", archived: false,
  createdAt: "2026-12-01T00:00:00.000Z", delivery: { deadline: null }, applications: [] as unknown[], ...over,
});
const NOW = new Date(2026, 11, 24, 10);

beforeEach(() => { jds = []; profile = {}; });

test("the last day comes first, then how well a job suits, then when it was saved", () => {
  const direction = jobDirection({ targetRoles: ["产品经理"], targetLocations: ["上海"], currentTitle: "会计" });
  const list = [
    job("old"),
    job("new", { createdAt: "2026-12-09T00:00:00.000Z" }),
    job("city", { location: "上海" }),
    job("both", { title: "产品经理", location: "上海" }),
    job("role", { title: "高级产品经理" }),
    job("later", { delivery: { deadline: "2026-12-30" } }),
    job("soon", { delivery: { deadline: "2026-12-27" } }),
    job("over", { title: "产品经理", location: "上海", delivery: { deadline: "2026-12-01" } }),
  ];
  const ranked = rankJobs(list, direction, NOW);
  assert.deepEqual(ranked.map(({ id }: { id: string }) => id), ["soon", "later", "both", "role", "city", "new", "old", "over"]);
  const reason = (id: string) => ranked.find((item: { id: string }) => item.id === id).reason;
  assert.equal(reason("soon"), "3 天后截止");
  assert.equal(reason("both"), "和目标岗位一致，城市也对");
  assert.equal(reason("role"), "和目标岗位一致");
  assert.equal(reason("city"), "在目标城市");
  assert.equal(reason("over"), "已过截止日期");
  assert.match(reason("old"), /存下$/u);
});

test("without wishes only the last day and the day it was saved count; the present job is not a wish", () => {
  assert.deepEqual(jobDirection({ currentTitle: "产品经理" }), NO_DIRECTION);
  const ranked = rankJobs([job("a", { title: "产品经理" }), job("b", { createdAt: "2026-12-09T00:00:00.000Z" })], NO_DIRECTION, NOW);
  assert.deepEqual(ranked.map(({ id }: { id: string }) => id), ["b", "a"]);
});

const option = (id: string, kind: string) => ({ value: id, choice: { kind: kind === "original" || kind === "preferred" ? "file" : "library", id }, kind });

test("the next job takes the user's own or a general resume, never one written for another job", () => {
  for (const kind of ["targeted", "other"]) assert.equal(carriedResume(option("x", kind)), undefined);
  assert.deepEqual(carriedResume(option("g", "generic")), { kind: "library", id: "g" });
  const main = option("main", "preferred");
  const second = option("second", "original");
  assert.equal(chosenResume([main, second], null, second.choice)?.value, "second");
  assert.equal(chosenResume([option("own", "targeted"), main, second], null, second.choice)?.value, "own");
  assert.equal(chosenResume([main, second], main.choice, second.choice)?.value, "main", "the job's own choice wins");
  assert.equal(chosenResume([main, option("o", "other")], null, { kind: "library", id: "o" })?.value, "main");
});

test("a referral goes on to the next job unless its posting says how to apply", () => {
  const web = { sourceUrl: "https://jobs.example.com/1", delivery: { email: null } } as never;
  const mail = { sourceUrl: null, delivery: { email: "hr@example.com" } } as never;
  const chat = { sourceUrl: "https://www.zhipin.com/job/1", delivery: { email: null } } as never;
  assert.equal(nextWay(web, "referral"), "referral");
  assert.equal(nextWay(mail, "referral"), "email");
  assert.equal(nextWay(chat, "offline"), "chat");
  assert.equal(nextWay(web, undefined), "web");
  assert.deepEqual(keptCarried({}, { way: "referral" }), { way: "referral" });
  assert.deepEqual(keptCarried({ way: "referral", resume: { kind: "file", id: "f" } }, { way: "web" }), { resume: { kind: "file", id: "f" } });
});

function panel() {
  const errors: string[] = [];
  const shown: unknown[] = [];
  const queue = useApplyQueue((message: string) => errors.push(message));
  const apply = useApplyPanel({ showTracker: (context: unknown) => shown.push(context), startJdAction: async () => false, queue });
  return { apply, queue, errors, shown };
}
const applied = (id: string) => { jds.find((item) => item.id === id).applications = [{}]; };

test("a queue goes on after each record without leaving the page, and ends with the count", async () => {
  jds = [job("a"), job("b", { delivery: { deadline: "2099-01-01" } }), job("c", { createdAt: "2026-12-02T00:00:00.000Z" }), job("done", { applications: [{}] })];
  const { apply, queue, shown } = panel();
  await apply.openApplyQueue(["a", "b", "c", "done", "a"]);
  assert.deepEqual(queue.state.value.ids, ["b", "c", "a"]);
  assert.equal(apply.applyingJobId.value, "b");

  applied("b");
  await apply.applicationRecorded("app-b", "b 公司");
  assert.equal(apply.applyingJobId.value, "c");
  assert.deepEqual(queue.state.value.last, { applicationId: "app-b", name: "b 公司" });
  assert.equal(apply.recordedApplication.value, undefined);
  assert.deepEqual(shown, []);

  await apply.nextApply();
  assert.equal(apply.applyingJobId.value, "a");
  await apply.nextApply();
  assert.equal(apply.applyingJobId.value, undefined);
  assert.equal(queue.state.value, undefined);
  assert.deepEqual(queue.summary.value, { applied: 1, skipped: 2, left: 0 });
  apply.showRecorded();
  assert.equal(queue.summary.value, undefined);
  assert.deepEqual(shown, [{}]);
});

test("closing the panel keeps the place; a job recorded elsewhere counts and a deleted one does not", async () => {
  jds = [job("a", { createdAt: "2026-12-04T00:00:00.000Z" }), job("b", { createdAt: "2026-12-03T00:00:00.000Z" }),
    job("c", { createdAt: "2026-12-02T00:00:00.000Z" }), job("d")];
  const { apply, queue } = panel();
  await apply.openApplyQueue(jds.map(({ id }) => id));
  apply.closeApply();
  assert.equal(apply.applyingJobId.value, undefined);

  // A single job opened meanwhile does not move the queue.
  apply.openApply("d");
  applied("d");
  await apply.applicationRecorded("app-d", "d");
  assert.equal(queue.state.value.index, 0);
  assert.deepEqual(apply.recordedApplication.value, { applicationId: "app-d", name: "d" });

  apply.resumeApplyQueue();
  assert.equal(apply.applyingJobId.value, "a");
  applied("a");
  jds = jds.filter(({ id }) => id !== "b");
  await apply.nextApply();
  assert.equal(apply.applyingJobId.value, "c");
  await apply.endApplyQueue();
  assert.deepEqual(queue.summary.value, { applied: 2, skipped: 0, left: 1 });
});

test("jobs that are all applied for start nothing and say so", async () => {
  jds = [job("a", { applications: [{}] })];
  const { apply, errors } = panel();
  await apply.openApplyQueue(["a"]);
  assert.equal(apply.applyingJobId.value, undefined);
  assert.equal(errors.length, 1);
});

test("the second click of a double click does not record or skip the next job", async () => {
  const { firstClick } = await import("../src/desktop/renderer/src/apply/first-click.js");
  let done = 0;
  for (const detail of [0, 1, 2, 3]) firstClick({ detail }, () => { done += 1; });
  assert.equal(done, 2);
});

test("records of the fill window move the queue, and one taken back there leaves no trace here", async () => {
  jds = [job("a", { createdAt: "2026-12-04T00:00:00.000Z" }), job("b", { createdAt: "2026-12-03T00:00:00.000Z" }),
    job("c", { createdAt: "2026-12-02T00:00:00.000Z" }), job("d")];
  const { apply, queue } = panel();
  await apply.openApplyQueue(["a", "b", "c"]);
  applied("a");
  assert.equal(await apply.recordedElsewhere("a", "app-a", "a 公司"), "b");
  assert.equal(apply.applyingJobId.value, "b");
  assert.equal(queue.state.value.last.applicationId, "app-a");

  apply.undoneElsewhere("app-a");
  assert.equal(queue.state.value.last, undefined);
  assert.equal(queue.current(), "b");
  // Recorded again after the undo: the fill window goes on where the queue stands.
  assert.equal(await apply.recordedElsewhere("a", "app-a2", "a 公司"), "b");
  // A single job beside the queue does not pull it along.
  assert.equal(await apply.recordedElsewhere("d", "app-d", "d 公司"), undefined);
  assert.equal(apply.recordedApplication.value.applicationId, "app-d");
  apply.undoneElsewhere("app-d");
  assert.equal(apply.recordedApplication.value, undefined);
});
