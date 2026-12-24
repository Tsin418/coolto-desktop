// A zone away from both the interview's and UTC, so each reading of a clock differs.
process.env.TZ = "Asia/Shanghai";
import assert from "node:assert/strict";
import test from "node:test";

import {
  interviewRecord, loadComponent, mountSfc, registerSfc, reminderRecord, settle, stubs,
} from "./support/tracker-sfc.js";

registerSfc(["InterviewEditorDialog", "ReminderEditorDialog", "NoteEditorDialog"]);
(globalThis as any).window = { coolto: {} };

async function openEditor(component: string, props: Record<string, unknown>) {
  const reviews: any[] = [];
  const view = mountSfc(await loadComponent(component), {
    interviews: [], nextRound: 1, onSave: (value: unknown) => reviews.push(value), ...props,
  });
  const time = view.root.byTag("input").find((node) => node.props.type === "datetime-local")!;
  return {
    root: view.root, time,
    zone: () => stubs("DialogSelect").findLast((select) => select.options.some((item: any) => item.value === "Asia/Tokyo")),
    submit: () => {
      view.root.byTag("form")[0]!.props.onSubmit({ preventDefault: () => undefined });
      return reviews.at(-1);
    },
  };
}

test("the interview time field runs on the clock of the zone beside it", async () => {
  const interview = interviewRecord("iv", {
    scheduledAt: "2026-12-18T15:00:00.000Z", timezone: "America/New_York",
  });
  const editor = await openEditor("InterviewEditorDialog", { interview });
  assert.equal(editor.zone()?.modelValue, "America/New_York");
  assert.equal(editor.time.value, "2026-12-18T10:00", "10:00 in New York, 23:00 in Shanghai");

  editor.time.type("2026-12-18T11:30");
  const value = editor.submit();
  assert.equal(value.scheduledAt, "2026-12-18T16:30:00.000Z");
  assert.equal(value.timezone, "America/New_York");
});

test("another time zone keeps the typed hour and says what it is here", async () => {
  const editor = await openEditor("InterviewEditorDialog", {});
  editor.time.type("2026-12-18T10:00");
  editor.zone()!["onUpdate:modelValue"]("America/New_York");
  await settle();
  assert.match(editor.root.text, /你这里是 .*23:00/u);
  const value = editor.submit();
  assert.deepEqual([value.scheduledAt, value.timezone], ["2026-12-18T15:00:00.000Z", "America/New_York"]);
});

test("a first interview offers to move the application on, and the user can say no", async () => {
  const advances: boolean[] = [];
  const editor = await openEditor("InterviewEditorDialog", {
    advanceFrom: "applied", onSave: (_value: unknown, advance: boolean) => advances.push(advance),
  });
  assert.match(editor.root.text, /同时把状态从「已投递」改为「面试」/u);
  editor.submit();
  const plain = await openEditor("InterviewEditorDialog", {
    onSave: (_value: unknown, advance: boolean) => advances.push(advance),
  });
  assert.doesNotMatch(plain.root.text, /同时把状态/u);
  plain.submit();
  assert.deepEqual(advances, [true, false]);
});

test("saving an interview without touching its time keeps the exact instant", async () => {
  // 01:30 happens twice on this day in New York; this is the second one, with seconds.
  const interview = interviewRecord("iv", {
    scheduledAt: "2026-11-01T06:30:15.000Z", timezone: "America/New_York",
  });
  const editor = await openEditor("InterviewEditorDialog", { interview });
  assert.equal(editor.time.value, "2026-11-01T01:30");
  assert.equal(editor.submit().scheduledAt, "2026-11-01T06:30:15.000Z");
});

test("a new interview is entered on this computer's clock", async () => {
  const editor = await openEditor("InterviewEditorDialog", {});
  assert.equal(editor.zone()?.modelValue, "Asia/Shanghai");
  assert.equal(editor.submit().scheduledAt, null);
  editor.time.type("2026-12-18T10:00");
  const value = editor.submit();
  assert.equal(value.scheduledAt, "2026-12-18T02:00:00.000Z");
  assert.equal(value.timezone, "Asia/Shanghai");
});

test("an interview saved with an unknown zone names the clock it is really edited on", async () => {
  const interview = interviewRecord("iv", {
    scheduledAt: "2026-12-18T02:00:00.000Z", timezone: "Beijing Time",
  });
  const editor = await openEditor("InterviewEditorDialog", { interview });
  assert.equal(editor.zone()?.modelValue, "Asia/Shanghai");
  assert.equal(editor.time.value, "2026-12-18T10:00");
  assert.equal(editor.submit().timezone, "Beijing Time", "the host keeps the stored zone");
});

test("moving a delivered reminder to a later time schedules it again", async () => {
  const reminder = reminderRecord("r", {
    status: "delivered", remindAt: "2026-12-01T01:00:00.000Z", deliveredAt: "2026-12-01T01:00:05.000Z",
  });
  const editor = await openEditor("ReminderEditorDialog", { reminder });
  const later = new Date(Date.now() + 86_400_000 + 8 * 3_600_000).toISOString().slice(0, 16);
  editor.time.type(later);
  await settle();
  assert.ok(stubs("DialogSelect").some((select) => select.modelValue === "scheduled"),
    "the status field shows the change");
  const value = editor.submit();
  assert.equal(value.status, "scheduled", "a reminder left as delivered never fires");
  assert.equal(value.deliveredAt, null);
});

test("renaming a delivered reminder keeps when it was due and delivered", async () => {
  const reminder = reminderRecord("r", {
    title: "Call HR", status: "delivered", remindAt: "2026-12-01T01:00:20.000Z",
    deliveredAt: "2026-12-01T01:00:25.000Z",
  });
  const editor = await openEditor("ReminderEditorDialog", { reminder });
  editor.root.byTag("input").find((node) => node !== editor.time)!.type("Call HR back");
  const value = editor.submit();
  assert.equal(value.title, "Call HR back");
  assert.equal(value.status, "delivered");
  assert.equal(value.remindAt, "2026-12-01T01:00:20.000Z");
  assert.equal(value.deliveredAt, "2026-12-01T01:00:25.000Z");
});

test("a test sent after applying does not move the application to interviews by itself", async () => {
  const advances: boolean[] = [];
  const editor = await openEditor("InterviewEditorDialog", {
    advanceFrom: "applied", onSave: (_value: unknown, advance: boolean) => advances.push(advance),
  });
  stubs("DialogSelect").findLast((select) => select.modelValue === "video")!["onUpdate:modelValue"]("assessment");
  await settle();
  editor.submit();
  assert.deepEqual(advances, [false]);
});

test("a click beside an editor does not throw away what was typed", async () => {
  for (const component of ["InterviewEditorDialog", "ReminderEditorDialog", "NoteEditorDialog"]) {
    let closed = 0;
    const view = mountSfc(await loadComponent(component), {
      interviews: [], nextRound: 1, onClose: () => { closed += 1; },
    });
    const beside = () => {
      const backdrop = view.root.byClass("dialog-backdrop")[0]!;
      backdrop.props.onMousedown({ target: backdrop, currentTarget: backdrop });
    };
    beside();
    assert.equal(closed, 1, `${component}: nothing was typed`);
    const field = view.root.byTag("textarea")[0]
      ?? view.root.byTag("input").find((node) => node.props.maxlength === "240")!;
    field.type("问了薪资范围和团队规模");
    await settle();
    beside();
    assert.equal(closed, 1, `${component}: typed input was thrown away`);
    view.unmount();
  }
});
