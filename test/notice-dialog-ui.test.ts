import assert from "node:assert/strict";
import test from "node:test";
import { pathToFileURL } from "node:url";

import type { NoticeCheckRequest, NoticeCheckView, NoticeTarget } from "../src/desktop/shared/types.js";
import { FakeNode, mountSfc, registerSfc, settle, stub } from "./support/tracker-sfc.js";

registerSfc(["MailUpdateDialog", "NoticeResult", "NoticeRoundPick", "NoticeManualTime"]);
(globalThis as any).window ??= { coolto: {} };
(globalThis as any).document ??= { querySelectorAll: () => [], activeElement: null };
(globalThis as any).HTMLElement ??= class {};
(FakeNode.prototype as any).querySelector = () => null;

const NOTICE = "【星河科技】邀请您12月28日14:00参加面试";
function recognized(target: NoticeTarget | null, over: Partial<Extract<NoticeCheckView, { recognized: true }>> = {}): NoticeCheckView {
  return {
    recognized: true, names: { companyName: "星河科技", roleName: "" }, target, problem: null,
    applications: [
      { id: "a1", companyName: "星河科技", roleName: "数据分析师", status: "applied" },
      { id: "a2", companyName: "星河科技", roleName: "产品经理", status: "applied" },
    ],
    update: target ? { id: "u1", facts: [{ label: "时间", value: "2026-12-28 14:00" }], warnings: ["这个面试时间已经过去。"] } : null,
    ...over,
  };
}

async function open(
  answer: (request: NoticeCheckRequest) => NoticeCheckView | Promise<NoticeCheckView>, failure?: string, undo?: object,
) {
  const requests: NoticeCheckRequest[] = [];
  const saved: string[] = [];
  const sent: string[] = [];
  let closed = 0;
  const api = { mailConnections: {
    checkNotice: async (request: NoticeCheckRequest) => { requests.push(request); return answer(request); },
    saveNotice: async (id: string) => { if (failure) throw new Error(failure); saved.push(id); return { applicationId: "a1", companyName: "星河科技", roleName: "数据分析师", ...undo ? { undoId: id } : {} }; },
  }, mailboxes: undo, calendar: { linkedInterviews: async () => [] } };
  const url = pathToFileURL(`${process.cwd()}/src/desktop/renderer/src/mail/MailUpdateDialog.vue`).href;
  const { root } = mountSfc((await import(url)).default, {
    api, onSubmit: (text: string) => sent.push(text), onClose: () => { closed += 1; },
  });
  const buttons = () => root.byTag("button").filter((node) => node.text.trim()).map((node) => node.text.trim());
  const button = (label: string) => root.byTag("button").find((node) => node.text.trim() === label)!;
  return {
    root, requests, saved, sent, buttons, button, closed: () => closed,
    paste: async (text: string) => { root.byTag("textarea")[0]!.type(text); await settle(); },
    submit: async () => { await root.byTag("form")[0]!.props.onSubmit({ preventDefault() {} }); await settle(); },
  };
}

test("a pasted notice shows what was recognized, and Save writes exactly that", async () => {
  const dialog = await open(() => recognized({ applicationId: "a1" }));
  assert.match(dialog.root.text, /邮件、短信、微信消息不限/u);
  assert.match(String(dialog.root.byTag("textarea")[0]!.props.placeholder), /例如：/u);
  assert.equal(dialog.button("交给助手识别").props.disabled, true, "nothing to read yet");

  await dialog.paste(NOTICE);
  assert.deepEqual(dialog.requests, [{ text: NOTICE }]);
  assert.match(dialog.root.text, /2026-12-28 14:00/u);
  assert.match(dialog.root.text, /这个面试时间已经过去。/u);
  assert.equal(stub("DialogSelect").modelValue, "a1");
  assert.deepEqual(dialog.buttons().slice(-3), ["取消", "交给助手识别", "保存"]);

  await dialog.submit();
  assert.deepEqual([dialog.saved, dialog.sent], [["u1"], []]);
  assert.match(dialog.root.text, /已更新“星河科技 · 数据分析师”/u);
  await dialog.button("再贴一条").props.onClick();
  await settle();
  assert.equal(dialog.root.byTag("textarea").length, 1, "the next notice can follow at once");
});

test("the user picks the application, and an unrecorded one needs its names", async () => {
  const dialog = await open(({ target }) => {
    const complete = target && ("applicationId" in target || target.companyName && target.roleName);
    return { ...recognized(target ?? null), ...complete ? {} : { update: null } } as NoticeCheckView;
  });
  await dialog.paste(NOTICE);
  assert.equal(stub("DialogSelect").modelValue, "", "two applications fit");
  assert.equal(dialog.button("保存").props.disabled, true);

  stub("DialogSelect")["onUpdate:modelValue"]("a2");
  await settle();
  assert.deepEqual(dialog.requests.at(-1), { text: NOTICE, target: { applicationId: "a2" } });
  assert.equal(dialog.button("保存").props.disabled, false);

  stub("DialogSelect")["onUpdate:modelValue"]("new");
  await settle();
  const [company, role] = dialog.root.byTag("input");
  assert.equal(company!.props.value, "星河科技", "starts with the name in the notice");
  assert.equal(dialog.button("保存").props.disabled, true, "the role is missing");
  assert.match(dialog.root.text, /填上公司和岗位名就能保存/u);
  role!.props.onInput({ target: { value: "算法工程师" } });
  await new Promise((resolve) => setTimeout(resolve, 400));
  assert.deepEqual(dialog.requests.at(-1)!.target, { companyName: "星河科技", roleName: "算法工程师" });
  assert.equal(dialog.button("保存").props.disabled, false);
});

test("what is not recognized goes to the Agent, with the reason", async () => {
  const dialog = await open(() => ({ recognized: false, doubt: "time" }));
  await dialog.paste("一面 12月28日14:00，二面 12月29日 10:00");
  assert.match(dialog.root.text, /时间没有写清楚，或者不止一个/u);
  assert.deepEqual(dialog.buttons().slice(-2), ["取消", "交给助手识别"]);
  await dialog.submit();
  assert.deepEqual(dialog.sent, ["一面 12月28日14:00，二面 12月29日 10:00"]);
  assert.equal(dialog.saved.length, 0);
});

test("the answer about an earlier text is not shown for the new one", async () => {
  const answers: ((view: NoticeCheckView) => void)[] = [];
  const dialog = await open(() => new Promise((resolve) => { answers.push(resolve); }));
  await dialog.paste(NOTICE);
  await dialog.paste("由于面试官临时有事，原定的面试取消");
  answers[0]!(recognized({ applicationId: "a1" }));
  await settle();
  assert.doesNotMatch(dialog.root.text, /2026-12-28 14:00/u);
  answers[1]!({ recognized: false, doubt: "round" });
  await settle();
  assert.match(dialog.root.text, /不止一轮面试/u);
});

test("a save that failed is read again, so the user can go on", async () => {
  let checks = 0;
  const dialog = await open(() => { checks += 1; return recognized({ applicationId: "a1" }, checks > 1
    ? { update: null, problem: "「投递与面试」里已经是这个状态，没有需要更新的内容" } : {}); }, "Error invoking remote method 'x': Error: 投递记录已变化，请重新检查后再确认");
  await dialog.paste(NOTICE);
  await dialog.submit();
  assert.match(dialog.root.text, /投递记录已变化/u, "the reason stays");
  assert.match(dialog.root.text, /已经是这个状态/u, "and what is true now is shown");
  assert.ok(dialog.root.byClass("form-error")[0]!.scrolled > 0, "it is brought into view, below a long list of interviews as well");
  assert.deepEqual(dialog.requests.at(-1), { text: NOTICE, target: { applicationId: "a1" } });
  assert.equal(dialog.button("保存").props.disabled, true);
});

test("a picked interview that is gone is asked about again, with nothing ready to save", async () => {
  const option = { round: 2, interviewType: "video" as const, companyName: "星河科技", from: "2026-12-30T10:00", to: "2026-12-29T16:30" };
  const before = { why: "unsure" as const, canceled: false, options: [{ ...option, value: "r1", round: 1 }, { ...option, value: "r2" }] };
  const after = { why: "gone" as const, canceled: false, options: [{ ...option, value: "r2" }] };
  let deleted = false;
  const dialog = await open(({ round }) => deleted ? recognized({ applicationId: "a1" }, { pick: after, update: null })
    : recognized({ applicationId: "a1" }, round ? { pick: before } : { pick: before, update: null }), "面试记录不存在");
  await dialog.paste(NOTICE);
  dialog.root.byTag("input").find((node) => node.props.value === "r1")!.props.onChange({});
  await settle();
  deleted = true;
  await dialog.submit();
  assert.match(dialog.root.text, /刚才选的那场面试已经删掉或结束了/u);
  assert.equal(dialog.root.byClass("form-error").length, 0, "it is said once");
  assert.equal(dialog.button("保存").props.disabled, true);
  assert.equal(dialog.root.byTag("input").some((node) => node.props.checked), false);
});

test("where only the user can tell the interview, the choice is checked again and then saved", async () => {
  const pick = {
    why: "same_round" as const, canceled: false,
    options: [
      { value: "r1", round: 1, interviewType: "video" as const, companyName: "星河科技", from: "2026-12-28T14:00", to: "2026-12-29T16:30" },
      { value: "new", round: null, interviewType: null, companyName: "星河科技", from: null, to: "2026-12-29T16:30" },
    ],
  };
  const dialog = await open(({ round }) => recognized({ applicationId: "a1" }, round ? { pick } : { pick, update: null }));
  await dialog.paste(NOTICE);
  assert.match(dialog.root.text, /这一场改了时间/u);
  assert.match(dialog.root.text, /另外一场面试/u);
  assert.equal(dialog.button("保存").props.disabled, true);

  const radios = dialog.root.byTag("input").filter((node) => node.props.type === "radio");
  assert.equal(radios.length, 2);
  radios[0]!.props.onChange({});
  await settle();
  assert.deepEqual(dialog.requests.at(-1), { text: NOTICE, target: { applicationId: "a1" }, round: "r1" });
  assert.equal(dialog.button("保存").props.disabled, false);
  await dialog.submit();
  assert.deepEqual(dialog.saved, ["u1"]);
});

test("after Save the dialog offers 撤销, which brings the notice back to be saved again", async () => {
  const undoneIds: string[] = [];
  const dialog = await open(() => recognized({ applicationId: "a1" }), undefined, {
    undoNotice: async (id: string) => {
      undoneIds.push(id);
      return { status: "undone", applicationId: "a1", removed: [], restored: [], revived: [] };
    },
  });
  await dialog.paste(NOTICE);
  await dialog.submit();
  await dialog.button("撤销").props.onClick();
  await settle();
  assert.deepEqual(undoneIds, ["u1"]);
  assert.match(dialog.root.text, /已撤销/u);
  assert.equal(dialog.root.byTag("textarea").length, 1);
  assert.deepEqual(dialog.buttons().slice(-3), ["取消", "交给助手识别", "保存"]);
  await dialog.submit();
  assert.deepEqual(dialog.saved, ["u1", "u1"]);
});

test("without a time of its own a notice can be saved with one the user types", async () => {
  const applications = [{ id: "a1", companyName: "星河科技", roleName: "数据分析师", status: "applied" as const }];
  const manual = { doubt: "time" as const, kinds: ["due" as const, "test" as const], as: "due" as const };
  const names = { companyName: "星河科技", roleName: "" };
  const target = { applicationId: "a1" };
  const dialog = await open((request) => request.manual?.at
    ? recognized(target, { manual }) : { recognized: false, doubt: "time", manual: { ...manual, applications, names, target } });
  await dialog.paste(NOTICE);
  assert.deepEqual(dialog.buttons().slice(-3), ["取消", "交给助手识别", "保存"], "the way that works is the main button");
  assert.equal(dialog.button("保存").props.disabled, true, "no time yet");

  dialog.root.byTag("input").find((node) => node.props["data-testid"] === "notice-manual-time")!.props.onInput({ target: { value: "2026-12-29T18:00" } });
  await new Promise((resolve) => setTimeout(resolve, 450));
  await settle();
  assert.deepEqual(dialog.requests.at(-1), { text: NOTICE, target, manual: { as: "due", at: "2026-12-29T18:00" } });
  assert.equal(dialog.button("保存").props.disabled, false);
  await dialog.submit();
  assert.deepEqual([dialog.saved, dialog.sent], [["u1"], []]);
});
