import assert from "node:assert/strict";
import test from "node:test";

import "./support/browser-electron-stub.js";
import type { KnownFacts } from "../src/browser/known-field-values.js";
import type { FormElementSummary, OpenField } from "../src/browser/types.js";

const { BrowserQuickStart } = await import("../src/desktop/main/browser/browser-quick-start.js");
const { BrowserPageOperatorImpl } = await import("../src/desktop/main/browser/browser-page-operator.js");
const { BrowserWriteAccessGate } = await import("../src/desktop/main/browser/browser-write-access-gate.js");
const { formInstruction } = await import("../src/browser/form-instructions.js");

const facts: KnownFacts = { name: "林晓然", email: "xiaoran@example.com", education: [], work: [], answers: [] };
const field = (fillId: string, label: string, currentValue = ""): FormElementSummary =>
  ({ fillId, elementType: "input", inputType: "text", label, placeholder: "", required: false, currentValue });

/** The operator with a page of plain text fields, whose writes go into the same log as real ones. `page`: what it makes of a value. */
function setup(fields: FormElementSummary[], connected: boolean, page = (_fillId: string, value: string) => value) {
  const gate = new BrowserWriteAccessGate();
  const active = { tabId: "t", origin: "https://hr.example", webContents: {} };
  const operator = new BrowserPageOperatorImpl(gate, { resolve: () => active as never }, { start: async () => undefined },
    { onGranted() {}, onRevoked() {} }, { pick: async () => [] });
  const log: string[] = [];
  const reviews: OpenField[][] = [];
  const told: string[] = [];
  Object.assign(operator, {
    tagElements: async () => fields.map((item) => ({ ...item })),
    fieldKind: async () => "text",
    fillField: async (fillId: string, value: string) => {
      assert.equal(operator.checkWriteAccess().ok, true, "only with the permission of the click");
      const box = fields.find((item) => item.fillId === fillId);
      if (!box) throw new Error("element_not_found");
      const shown = box.currentValue = page(fillId, value);
      log.push(fillId);
      return { label: "", shown, problem: "", newFields: 0 };
    },
    takeBack: async (fillId: string) => {
      const box = fields.find((item) => item.fillId === fillId);
      if (box) box.currentValue = "";
      log.splice(log.indexOf(fillId), 1);
    },
    getFillLog: () => log.map((fillId) => ({ fillId })),
    readOpenFields: async () => [],
    enterReview: (open: OpenField[]) => { reviews.push(open); operator.fillConsent.reviewStarted(); },
  });
  const quick = new BrowserQuickStart({ operator: () => operator, connected: () => connected, tell: (_notice, names) => told.push(...names) });
  quick.connect(async () => facts);
  const start = () => quick.start(operator.fillConsent.offer()!, {});
  return { operator, fields, log, reviews, told, start, active };
}

test("without a model the known fields are filled and the check lists what is still empty", async () => {
  const { start, fields, reviews, operator } = setup([field("a", "姓名"), field("b", "邮箱"), field("c", "自我介绍")], false);
  assert.deepEqual(await start(), { chat: false });
  assert.deepEqual(fields.map((item) => item.currentValue), ["林晓然", "xiaoran@example.com", ""]);
  assert.deepEqual(reviews.map((open) => open.map((item) => item.label)), [["自我介绍"]]);
  assert.equal(operator.checkWriteAccess().ok, false, "the permission of this fill is over");
});

test("without a model and without anything known, the bar says what is empty and no check appears", async () => {
  const { start, reviews, told } = setup([field("c", "自我介绍")], false);
  assert.deepEqual(await start(), { chat: false });
  assert.deepEqual(reviews, []);
  assert.deepEqual(told, ["自我介绍"]);
});

test("with a model only the rest is handed on, under the same click", async () => {
  const { start, operator, reviews, log } = setup([field("a", "姓名"), field("c", "自我介绍")], true);
  const started = await start();
  assert.ok(started.chat && started.ticket);
  assert.equal(started.prefilled, 1);
  assert.deepEqual(reviews, [], "the check comes once, after the assistant");
  assert.equal(operator.fillConsent.redeem(started.ticket, "chat"), true);
  assert.equal(operator.checkWriteAccess().ok, true);
  // The answer breaks down, or asks for no check: what was filled in is still shown for checking.
  operator.fillConsent.runEnded("chat", false, undefined, "unasked");
  assert.equal(reviews.length, 1);
  assert.equal(log.length, 1);
  const page = { title: "网申", url: "https://hr.example/apply", prefilled: started.prefilled! };
  assert.match(formInstruction(page, "fill_form", "网申", (text, values) => text.replace("{count}", values.count ?? "")), /已经按我的资料填好 1 栏/u);
});

test("when nothing is left for the assistant, no model is asked at all", async () => {
  const { start, reviews } = setup([field("a", "姓名"), field("b", "邮箱")], true);
  assert.deepEqual(await start(), { chat: false });
  assert.equal(reviews.length, 1);
});

test("closing the notice about a waiting button keeps it counted", async () => {
  const { withWaiting } = await import("../src/desktop/main/browser/browser-form-hand-over.js");
  const reviewed = { action: "accepted" as const, acceptedCount: 1, rejectedCount: 0 };
  assert.deepEqual(withWaiting(reviewed, { text: "上传附件", count: 1 }).left, { count: 1, names: ["上传附件"] });
  assert.equal(withWaiting(reviewed, undefined).left, undefined);
});

test("a value the page cuts, and one that stands under another question by now, is taken back", async () => {
  const fields = [field("a", "姓名"), field("b", "邮箱")];
  const cut = setup(fields, false, (fillId, value) => fillId === "b" ? value.slice(0, 9) : value);
  await cut.start();
  assert.deepEqual(fields.map((item) => item.currentValue), ["林晓然", ""]);
  assert.deepEqual(cut.reviews.map((open) => open.map((item) => item.label)), [["邮箱"]], "it is listed as still empty");
  for (const [label, stays] of [["推荐人", false], ["姓名（推荐人）", false], ["姓名 林晓然", true], ["姓名 ✓", true]] as const) {
    const later = [field("a", "姓名"), field("b", "邮箱")];
    const moved = setup(later, false, (fillId, value) => {
      if (fillId === "b") later[0]!.label = label;
      return value;
    });
    await moved.start();
    assert.deepEqual(later.map((item) => item.currentValue), [stays ? "林晓然" : "", "xiaoran@example.com"], label);
    assert.deepEqual(moved.log, stays ? ["a", "b"] : ["b"], label);
  }
});

test("a number or a month the page writes in its own way is the same answer", async () => {
  const { showsWhole } = await import("../src/desktop/main/browser/browser-written-check.js");
  for (const [text, shown] of [["+86 13800000000", "138 0000 0000"], ["13800000000", "138-0000-0000"], ["2024-07", "07/2024"], ["2024-07", "2024年7月"], ["2024-07", "7/2024"], ["2021-09-01", "09/01/2021"],
    ["https://github.com/xr", "github.com/xr"], ["Xiaoran Lin", "XIAORAN LIN"],
    ["13800000000", "+86 138 0000 0000"], ["linkedin.com/in/xr", "https://www.linkedin.com/in/xr"]]) assert.equal(showsWhole(text!, shown!), true, shown);
  for (const [text, shown] of [["+86 13800000000", "+86 1380000"], ["13800000000", "(138) 000-0000"], ["2024-07", "2024"], ["林晓然", ""],
    ["Xiaoran Lin", "Lin"], ["+86 13800000000", "3800000000"], ["13800000000", "+31 13800000000"], ["2024-07", "2024-06-07"]]) {
    assert.equal(showsWhole(text!, shown!), false, shown);
  }
});

test("an entry without a company of its own does not lend its title as one", async () => {
  const { readKnownFacts } = await import("../src/desktop/main/browser/browser-quick-fill-facts.js");
  const work = (id: string, title: string, organization: string | null) => ({ id, category: "work", status: "active", deletedAt: null, title, organization,
    role: "工程师", startDate: "2024-07", endDate: null, currentRevision: null });
  const known = await readKnownFacts({
    profiles: { getUserProfile: async () => ({ fullName: "林晓然" }) }, agentHarness: { answers: { list: async () => [] } },
    experiences: { searchExperiences: async () => ({ items: [work("1", "后台重构", null), work("2", "前端开发", "甲公司")], nextCursor: null }) },
  } as never, undefined);
  assert.deepEqual(known.work.map(({ company }) => company), [undefined, "甲公司"]);
});

test("a page that is loaded anew while it is filled is filled again, and only what stands there is checked", async () => {
  const fields = [field("a1", "姓名"), field("b1", "邮箱")];
  let loads = 0;
  const made = setup(fields, false, (fillId, value) => {
    if (fillId === "b1" && !loads) { loads += 1; fields.splice(0, 2, field("a2", "姓名"), field("b2", "邮箱")); }
    return value;
  });
  await made.start();
  assert.deepEqual(fields.map((item) => item.currentValue), ["林晓然", "xiaoran@example.com"]);
  assert.deepEqual(made.log, ["a2", "b2"]);
  assert.equal(made.reviews.length, 1);
});

test("a page loaded anew before anything was filled is not taken for a form that asks for nothing known", async () => {
  // The first write is lost with the page, and so is the reading that comes with the click.
  const fields = [field("a1", "姓名"), field("b1", "邮箱")];
  let loads = 0;
  const made = setup(fields, false, (_fillId, value) => {
    if (!loads) { loads += 1; fields.splice(0, 2, field("a2", "姓名"), field("b2", "邮箱")); throw new Error("页面已经换了"); }
    return value;
  });
  const read = made.operator.tagElements.bind(made.operator);
  let reads = 0;
  made.operator.tagElements = async () => { reads += 1; if (reads === 1) throw new Error("页面已经换了"); return read(); };
  await made.start();
  assert.deepEqual(fields.map((item) => item.currentValue), ["林晓然", "xiaoran@example.com"]);
  assert.equal(made.reviews.length, 1);
  assert.deepEqual(made.told, []);
});

test("a box drawn anew with its value stays on the list to check", async () => {
  const fields = [field("a1", "姓名"), field("b1", "邮箱")];
  const made = setup(fields, false, (fillId, value) => {
    if (fillId === "b1") fields[0]!.fillId = "a2";
    return value;
  });
  await made.start();
  assert.deepEqual(made.log, ["a1", "b1"], "the value is there, so it is not dropped silently");
});

test("looking at another tab holds the fill up, and it goes on when the user is back", async () => {
  const fields = [field("a", "姓名"), field("b", "邮箱")];
  const made = setup(fields, false, (fillId, value) => {
    if (fillId === "a") { made.active.tabId = "other"; setTimeout(() => { made.active.tabId = "t"; }, 500); }
    return value;
  });
  const done = made.start();
  await new Promise((wait) => setTimeout(wait, 200));
  assert.deepEqual(fields.map((item) => item.currentValue), ["林晓然", ""], "nothing is written while another tab is in front");
  assert.deepEqual(await done, { chat: false });
  assert.deepEqual(fields.map((item) => item.currentValue), ["林晓然", "xiaoran@example.com"]);
  assert.equal(made.reviews.length, 1);
});

test("a fill that waits for its tab ends with the stop, and does not go on in another form", async () => {
  const fields = [field("a", "姓名"), field("b", "邮箱")];
  const made = setup(fields, true, (fillId, value) => { if (fillId === "a") made.active.tabId = "other"; return value; });
  const done = made.start();
  await new Promise((wait) => setTimeout(wait, 100));
  made.operator.fillConsent.stop();
  made.active.tabId = "t";
  assert.deepEqual(await done, { chat: false });
  assert.deepEqual(made.log, ["a"]);
});

test("the list says whose name is still empty", async () => {
  const fields = [{ ...field("a", "姓名"), section: "基本信息" }, { ...field("c", "姓名"), section: "紧急联系人" }, { ...field("d", "自我评价"), required: true }, field("e", "身份证号")];
  const { start, reviews } = setup(fields, false);
  await start();
  assert.deepEqual(reviews.map((open) => open.map(({ label, reason }) => [label, reason])), [[["紧急联系人 / 姓名", "empty"], ["自我评价", undefined]]],
    "and calls required only what the page requires");
});
