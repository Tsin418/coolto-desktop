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
      const shown = fields.find((item) => item.fillId === fillId)!.currentValue = page(fillId, value);
      log.push(fillId);
      return { label: "", shown, problem: "", newFields: 0 };
    },
    takeBack: async (fillId: string) => {
      fields.find((item) => item.fillId === fillId)!.currentValue = "";
      log.splice(log.indexOf(fillId), 1);
    },
    getFillLog: () => log.map((fillId) => ({ fillId })),
    readOpenFields: async () => [],
    enterReview: (open: OpenField[]) => { reviews.push(open); operator.fillConsent.reviewStarted(); },
  });
  const quick = new BrowserQuickStart({ operator: () => operator, connected: () => connected, tell: (_notice, names) => told.push(...names) });
  quick.connect(async () => facts);
  const start = () => quick.start(operator.fillConsent.offer()!, {});
  return { operator, fields, log, reviews, told, start };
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
  const later = [field("a", "姓名"), field("b", "邮箱")];
  const moved = setup(later, false, (fillId, value) => {
    if (fillId === "b") later[0]!.label = "推荐人";
    return value;
  });
  await moved.start();
  assert.deepEqual(later.map((item) => item.currentValue), ["", "xiaoran@example.com"]);
  assert.deepEqual(moved.log, ["b"]);
});

test("a number or a month the page writes in its own way is the same answer", async () => {
  const { showsWhole } = await import("../src/desktop/main/browser/browser-written-check.js");
  for (const [text, shown] of [["+86 13800000000", "138 0000 0000"], ["13800000000", "138-0000-0000"], ["2024-07", "07/2024"], ["2024-07", "2024年7月"],
    ["https://github.com/xr", "github.com/xr"], ["Xiaoran Lin", "XIAORAN LIN"]]) assert.equal(showsWhole(text!, shown!), true, shown);
  for (const [text, shown] of [["+86 13800000000", "+86 1380000"], ["13800000000", "(138) 000-0000"], ["2024-07", "2024"], ["林晓然", ""]]) {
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
