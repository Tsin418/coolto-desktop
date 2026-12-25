import assert from "node:assert/strict";
import test from "node:test";

import { InterviewProposalService } from "../src/desktop/main/tracker/interview-proposal-service.js";
import { InterviewSyncStore } from "../src/desktop/main/tracker/interview-sync-store.js";
import { ReminderSyncStore } from "../src/desktop/main/tracker/reminder-sync-store.js";
import { ApplicationSyncStore } from "../src/desktop/main/application-library/application-sync-store.js";
import { createPromptMessage, messageText } from "../src/desktop/main/agent-prompt-message.js";
import { withoutHostBlocks } from "../src/agent/internal-prompt.js";
import type { InterviewInput, ReminderInput } from "../src/tracker/child-types.js";
import { followInterview } from "../src/tracker/interview-reminder-follow.js";
import { resolveInstant } from "../src/tracker/zoned-instant.js";
import { noop, openStore } from "./support/tracker-real-store.js";

const at = (hours: number) => new Date(Math.floor(Date.now() / 1000) * 1000 + hours * 3_600_000).toISOString();

async function setup() {
  const store = await openStore();
  const applications = new ApplicationSyncStore(store, noop);
  const interviews = new InterviewSyncStore(store, noop);
  const reminders = new ReminderSyncStore(store, noop);
  const proposals = new InterviewProposalService(interviews);
  const application = await applications.createApplication({
    companyName: "星河", roleName: "前端", appliedAt: at(-240), deliveryMethod: "manual", targetUrl: null,
    jdId: null, resumeId: null, pendingConfirmation: false, source: "manual",
  } as never);
  const input: InterviewInput = {
    roundNumber: 1, interviewType: "video", scheduledAt: at(72), timezone: "Asia/Shanghai",
    durationMinutes: 60, locationOrLink: null, interviewer: null, status: "scheduled",
  };
  const interview = await interviews.create(application.id, input);
  const remind = (title: string, hours: number, more: Partial<ReminderInput> = {}) => reminders.create(application.id, {
    interviewRoundId: interview.id, title, remindAt: at(hours), status: "scheduled", deliveredAt: null, ...more,
  });
  const save = async (change: Partial<InterviewInput>) => {
    const proposal = await proposals.prepareUpdate(interview.id, { ...input, ...change });
    await proposals.execute(proposal.id);
    return proposal.reminders;
  };
  const read = async () => new Map((await reminders.list(application.id)).map((item) => [item.title, item]));
  return { application, interview, remind, save, read, input, reminders };
}

test("a reminder of the user moves with its interview, keeps its distance, and comes back after a cancel", async () => {
  const value = await setup();
  await value.remind("前一天准备", 48);
  await value.remind("已经弹过", 1, { status: "delivered", deliveredAt: at(0) });
  await value.remind("忽略过", 50, { status: "dismissed" });
  await value.remind("交作业", 40, { dueAt: at(41) });
  await value.remind("和这场无关", 30, { interviewRoundId: null });

  assert.deepEqual(await value.save({ scheduledAt: at(96) }), { moved: 2, closed: 0 });
  let found = await value.read();
  const hours = (title: string) => Math.round((Date.parse(found.get(title)!.remindAt) - Date.parse(at(0))) / 3_600_000);
  assert.deepEqual(["前一天准备", "已经弹过", "忽略过", "交作业", "和这场无关"].map(hours), [72, 25, 50, 40, 30]);
  assert.equal(found.get("已经弹过")!.status, "scheduled", "its new time is still to come, so it speaks again");

  assert.deepEqual(await value.save({ scheduledAt: at(96), status: "canceled" }), { moved: 0, closed: 3 });
  found = await value.read();
  assert.deepEqual([found.get("前一天准备")!.status, found.get("交作业")!.status, found.get("忽略过")!.status,
    found.get("和这场无关")!.status], ["canceled", "canceled", "dismissed", "scheduled"]);

  await value.save({ scheduledAt: at(96) });
  found = await value.read();
  assert.deepEqual([found.get("前一天准备")!.status, found.get("交作业")!.status, found.get("忽略过")!.status],
    ["scheduled", "scheduled", "dismissed"]);
  assert.equal(hours("前一天准备"), 72);
});

test("taking a cancel back leaves the reminders the user had canceled before", async () => {
  const value = await setup();
  await value.remind("自己取消的", 48, { status: "canceled" });
  await value.remind("前一天准备", 40);
  await value.save({ status: "canceled" });
  // Editing the canceled round must not forget what calling it off closed.
  await value.save({ status: "canceled", locationOrLink: "张江" });
  await value.save({ status: "scheduled" });
  const found = await value.read();
  assert.deepEqual([found.get("前一天准备")!.status, found.get("自己取消的")!.status], ["scheduled", "canceled"]);
});

test("nothing is said or written when a save touches neither time nor whether it takes place", async () => {
  const value = await setup();
  await value.remind("前一天准备", 48);
  const before = (await value.read()).get("前一天准备")!;
  assert.equal(await value.save({ locationOrLink: "张江" }), undefined);
  assert.equal(await value.save({ status: "completed" }), undefined);
  assert.equal((await value.read()).get("前一天准备")!.entityVersion, before.entityVersion);
});

test("a saved resume that is only read may come with its job; a draft being edited may not", () => {
  const prompt = {
    conversationId: "c", text: "准备面试", jdReference: { jdId: "jd-1", title: "前端", action: "discuss" as const },
    resumeReference: {
      artifactId: "r-1", targetType: "resume" as const, targetId: "r-1", resumeId: "r-1", label: "前端版",
      source: "cloud" as const, operationMode: "read_only" as const,
    },
  };
  const text = messageText(createPromptMessage(prompt, []));
  assert.match(text, /jd_id: jd-1/u);
  assert.match(text, /resume_id: r-1/u);
  assert.equal(withoutHostBlocks(text), "准备面试");
  assert.throws(() => createPromptMessage({ ...prompt, resumeReference: { ...prompt.resumeReference, source: "local" as const } }, []), /不能同时引用/u);
});

test("a new time written as a clock moves the reminder in the zone of the interview, wherever this computer is", () => {
  for (const timezone of ["Asia/Shanghai", "America/New_York", "Europe/London"]) {
    const round = { id: "round", scheduledAt: "2026-12-28T06:00:00.000Z", timezone, status: "scheduled" as const };
    const instant = new Date(resolveInstant("2026-12-29T16:30", timezone)).toISOString();
    const reminder = { id: "r", interviewRoundId: "round", title: "准备", remindAt: "2026-12-28T05:00:00.000Z", status: "scheduled", deliveredAt: null, dueAt: null };
    const moved = (scheduledAt: string) => followInterview(round, { scheduledAt, timezone, status: "scheduled" }, [reminder as never], 0)[0]!.input.remindAt;
    assert.equal(moved("2026-12-29T16:30"), moved(instant), timezone);
    assert.equal(Date.parse(moved(instant)), Date.parse(instant) - 3_600_000, timezone);
  }
});
