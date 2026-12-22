process.env.TZ = "Asia/Shanghai";
import assert from "node:assert/strict";
import test from "node:test";

import {
  loadComponent, mountSfc, registerSfc, reminderRecord, settle,
} from "./support/tracker-sfc.js";

registerSfc(["ReminderEditorDialog"]);

async function open(props: Record<string, unknown> = {}) {
  const reviews: any[] = [];
  const view = mountSfc(await loadComponent("ReminderEditorDialog"), {
    interviews: [], subject: "星河科技 · 后端开发", onReview: (value: unknown) => reviews.push(value), ...props,
  });
  const field = (type: string) => view.root.byTag("input").find((node) => node.props.type === type);
  return {
    ...view, field,
    dayOnly: async (on: boolean) => {
      field("checkbox")!.props.onChange({ target: { checked: on } });
      await settle();
    },
    review: () => {
      view.root.byTag("form")[0]!.props.onSubmit({ preventDefault: () => undefined });
      return reviews.at(-1);
    },
  };
}

test("a reminder can name only a day, which means 09:00 on this computer's clock", async (t) => {
  const editor = await open();
  t.after(editor.unmount);
  assert.match(editor.root.text, /星河科技 · 后端开发/u);
  assert.match(editor.root.text, /只选日期，当天 09:00 提醒/u);
  assert.equal(editor.field("date"), undefined, "a time is asked for by default");
  await editor.dayOnly(true);
  assert.equal(editor.field("datetime-local"), undefined);
  editor.field("date")!.type("2099-03-05");
  assert.equal(editor.review().remindAt, "2099-03-05T01:00:00.000Z");
  await editor.dayOnly(false);
  assert.equal(editor.field("datetime-local")!.value, "2099-03-05T09:00");
});

test("a time that has already passed is said to notify right away", async (t) => {
  const editor = await open();
  t.after(editor.unmount);
  assert.doesNotMatch(editor.root.text, /已经过去/u);
  await editor.dayOnly(true);
  editor.field("date")!.type("2020-01-01");
  await settle();
  assert.match(editor.root.text, /已经过去，保存后会马上提醒/u);
});

test("an untouched reminder keeps its exact instant", async (t) => {
  const reminder = reminderRecord("r", { remindAt: "2099-03-05T01:00:30.000Z" });
  const editor = await open({ reminder });
  t.after(editor.unmount);
  assert.equal(editor.review().remindAt, "2099-03-05T01:00:30.000Z");
});
