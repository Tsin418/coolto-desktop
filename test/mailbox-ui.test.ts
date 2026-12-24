import assert from "node:assert/strict";
import test from "node:test";

import type { FoundNoticeView, MailboxConnectResult, MailboxState, MailboxView } from "../src/desktop/shared/types.js";
import { FakeNode, loadComponent, mountSfc, registerSfc, settle, stubs } from "./support/tracker-sfc.js";

registerSfc(["MailboxConnectDialog", "MailboxSettings", "MailboxRow", "MailFoundNotices", "TodaySection", "MailUpdateDialog"]);
(globalThis as any).document ??= { querySelectorAll: () => [], activeElement: null };
(globalThis as any).HTMLElement ??= class {};
const stored = new Map<string, string>();
(globalThis as any).localStorage = { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => { stored.set(key, value); } };
(FakeNode.prototype as any).querySelector = () => null;

const box = (over: Partial<MailboxView> = {}): MailboxView =>
  ({ id: "m1", service: "qq", address: "me@qq.com", host: "imap.qq.com", lastCheckedAt: new Date().toISOString(), problem: null, stopped: false, ...over });
const notice = (over: Partial<FoundNoticeView> = {}): FoundNoticeView => ({
  id: "n1", kind: "interview", unclear: false, companyName: "星河科技", roleName: "后端开发工程师", at: "2027-01-06T06:00:00.000Z", due: false,
  subject: "面试邀请", sender: "hr@xinghe.example", receivedAt: "2026-12-25T01:00:00.000Z", ...over,
});

function host(input: { state?: Partial<MailboxState>; found?: FoundNoticeView[]; answer?: MailboxConnectResult } = {}) {
  const calls: string[] = [];
  const state: MailboxState = { mailboxes: [], checking: false, notify: true, ...input.state };
  let found = input.found ?? [];
  const note = (name: string) => async (...values: unknown[]) => { calls.push([name, ...values.map((value) => JSON.stringify(value))].join(" ")); return state; };
  const api = {
    data: { onChanged: () => () => undefined },
    shell: { openExternal: note("open") },
    mailboxes: {
      state: async () => ({ ...state }), found: async () => found, onChanged: () => () => undefined, onOpen: () => () => undefined,
      connect: async (value: unknown) => { await note("connect")(value); return input.answer ?? { ok: true, state }; },
      cancelConnect: note("cancel"), check: note("check"), disconnect: note("disconnect"), setNotify: note("notify"),
      text: async (id: string) => { calls.push(`text ${id}`); return "发件人：星河科技\n邀请您参加面试"; },
      dismiss: async (id: string) => { calls.push(`dismiss ${id}`); found = found.filter((item) => item.id !== id); },
    },
  };
  return { api, calls };
}
async function show(name: string, props: Record<string, unknown>) {
  const { root, unmount } = mountSfc(await loadComponent(name, "mail"), props);
  await settle();
  const button = (label: string) => root.byTag("button").find((node) => node.text.trim() === label);
  return {
    root, unmount, button,
    press: async (label: string) => {
      const node = button(label);
      assert.ok(node, `no "${label}" in: ${root.byTag("button").map((item) => item.text.trim()).join(" | ")}`);
      await node.props.onClick?.({ preventDefault() {}, stopPropagation() {} });
      await settle();
    },
    fill: async (id: string, value: string) => { root.byTag("input").find((node) => node.props["data-testid"] === id)!.type(value); await settle(); },
    submit: async () => { await root.byTag("form")[0]!.props.onSubmit({ preventDefault() {} }); await settle(); },
  };
}

test("the address leads to the steps of its service, and a refusal says what to do", async () => {
  const { api, calls } = host({ answer: { ok: false, problem: "rejected", oddCode: true } });
  const page = await show("MailboxConnectDialog", { api });
  await page.fill("mailbox-address", "me@163.com");
  assert.match(page.root.text, /POP3\/SMTP\/IMAP/u);
  assert.match(page.root.text, /不会改动、标记或发送邮件/u);
  assert.equal(page.button("连接")!.props.disabled, true, "there is no code yet");
  await page.fill("mailbox-code", "Passw0rd!");
  await page.submit();
  assert.deepEqual(calls, [`connect ${JSON.stringify({ service: "netease163", address: "me@163.com", code: "Passw0rd!" })}`]);
  assert.match(page.root.text, /像是登录密码/u);
  await page.fill("mailbox-code", "abcdefghijklmnop");
  assert.doesNotMatch(page.root.text, /像是登录密码/u);

  // Microsoft takes no password any more: no field for one, only the other way.
  await page.fill("mailbox-address", "me@outlook.com");
  assert.match(page.root.text, /粘贴通知/u);
  assert.equal(page.root.byTag("input").length, 1);
  assert.equal(page.button("连接")!.props.disabled, true);
  page.unmount();
});

test("a connected mailbox can be looked at, given a new code and disconnected", async () => {
  const { api, calls } = host({ state: { mailboxes: [box({ stopped: true, problem: "rejected" })] } });
  const page = await show("MailboxSettings", { api });
  assert.match(page.root.text, /me@qq\.com/u);
  assert.match(page.root.text, /授权码不管用了/u);
  await page.press("再试一次");
  await page.press("断开");
  assert.deepEqual(calls, ['check "m1"'], "one press does not disconnect");
  await page.press("再次确认断开");
  assert.deepEqual(calls, ['check "m1"', 'disconnect "m1"']);
  await page.press("更换授权码");
  assert.equal(page.root.byTag("input").find((node) => node.props["data-testid"] === "mailbox-address")!.props.readonly, true);
  assert.match(page.root.text, /生成授权码/u);
  page.unmount();
});

test("what was found is one line each, opened with its text or taken off the list", async () => {
  const { api, calls } = host({ state: { mailboxes: [box()] }, found: [
    notice(), notice({ id: "n2", kind: "test", companyName: "", subject: "在线测评邀请", due: true, at: "2027-01-08T10:00:00.000Z" }),
  ] });
  const opened: unknown[] = [];
  const page = await show("MailFoundNotices", { api, now: Date.parse("2026-12-25T02:00:00.000Z"), offer: true, onOpen: (value: unknown) => opened.push(value) });
  const rows = page.root.byClass("today-row").map((node) => node.text);
  assert.match(rows[0]!, /可能是面试通知：星河科技，1月6日/u);
  assert.match(rows[0]!, /hr@xinghe\.example/u);
  assert.match(rows[1]!, /可能是笔试通知：在线测评邀请，1月8日.* 前/u);
  await page.press("核对");
  assert.deepEqual(opened, [{ id: "n1", text: "发件人：星河科技\n邀请您参加面试" }]);
  await page.press("不是通知");
  assert.deepEqual(calls, ["text n1", "dismiss n1"]);
  assert.equal(page.root.byClass("today-row").length, 1);
  page.unmount();
});

test("Today offers a mailbox to those who applied somewhere, until they do not want it", async () => {
  const quiet = await show("MailFoundNotices", { api: host().api, now: Date.now(), offer: false });
  assert.equal(quiet.root.text.trim(), "");
  quiet.unmount();
  const page = await show("MailFoundNotices", { api: host().api, now: Date.now(), offer: true });
  assert.match(page.root.text, /连接邮箱后/u);
  page.root.byTag("button").find((node) => node.props["aria-label"] === "不再显示")!.props.onClick({});
  await settle();
  assert.equal(page.root.text.trim(), "");
  page.unmount();
  const again = await show("MailFoundNotices", { api: host().api, now: Date.now(), offer: true });
  assert.equal(again.root.text.trim(), "");
  again.unmount();
});

test("a mailbox that can no longer be read can be let go of, and one that is lost later is told again", async () => {
  stored.clear();
  const today = (state: Partial<MailboxState>) => show("MailFoundNotices", { api: host({ state }).api, now: Date.now(), offer: true });
  const first = await today({ lost: true });
  assert.match(first.root.text, /以前连接的邮箱读不出来了/u);
  first.root.byTag("button").find((node) => node.props["aria-label"] === "不再显示")!.props.onClick({});
  await settle();
  assert.equal(first.root.text.trim(), "");
  first.unmount();
  const next = await today({ lost: true });
  assert.equal(next.root.text.trim(), "");
  next.unmount();
  (await today({ mailboxes: [box()] })).unmount();
  const later = await today({ lost: true });
  assert.match(later.root.text, /以前连接的邮箱读不出来了/u);
  later.unmount();
});

test("a found mail opens the check already filled in, and is dealt with once it is saved", async () => {
  const { api, calls } = host();
  const texts: string[] = [];
  const update = { id: "u1", facts: [{ label: "时间", value: "2027-01-06 14:00" }], warnings: [] };
  const mailConnections = {
    checkNotice: async ({ text }: { text: string }) => { texts.push(text); return {
      recognized: true, names: { companyName: "星河科技", roleName: "" }, target: { applicationId: "a1" }, problem: null, update,
      applications: [{ id: "a1", companyName: "星河科技", roleName: "后端开发工程师", status: "applied" }] }; },
    saveNotice: async () => ({ applicationId: "a1", companyName: "星河科技", roleName: "后端开发工程师" }),
  };
  const page = await show("MailUpdateDialog", { api: { ...api, mailConnections }, found: { id: "n1", text: "邀请您参加面试" } });
  assert.deepEqual(texts, ["邀请您参加面试"]);
  assert.match(page.root.text, /核对通知/u);
  assert.equal(stubs("NoticeResult").length, 1);
  assert.deepEqual(calls, [], "looking at it settles nothing");
  await page.submit();
  assert.deepEqual(calls, ["dismiss n1"]);
  assert.equal(page.button("再贴一条"), undefined);
  page.unmount();
});

test("a code never goes to the service of an address that was typed before", async () => {
  const { api, calls } = host();
  const page = await show("MailboxConnectDialog", { api });
  await page.fill("mailbox-address", "me@qq.com");
  await page.fill("mailbox-code", "abcdefghijklmnop");
  await page.fill("mailbox-address", "me@company.example");
  assert.equal(page.button("连接")!.props.disabled, true, "the service has to be chosen again");
  await page.submit();
  assert.deepEqual(calls, []);
  page.unmount();
});

test("a new code for a mailbox with a server of its own does not ask for the server again", async () => {
  const { api, calls } = host();
  const page = await show("MailboxConnectDialog", { api, mailbox: box({ service: "other", address: "me@company.example", host: "imap.company.example" }) });
  await page.fill("mailbox-code", "secret");
  await page.submit();
  assert.deepEqual(calls, [`connect ${JSON.stringify({ service: "other", address: "me@company.example", code: "secret", host: "imap.company.example" })}`]);
  page.unmount();
});

test("a very long subject leaves room for the time and the other mails", async () => {
  const { api } = host({ state: { mailboxes: [box()] }, found: [notice({ companyName: "", subject: `Interview ${"W".repeat(290)}` })] });
  const page = await show("MailFoundNotices", { api, now: Date.parse("2026-12-25T02:00:00.000Z"), offer: true });
  const title = page.root.byTag("strong")[0]!.text;
  assert.match(title, /Interview W+…，1月6日/u);
  assert.doesNotMatch(page.root.text, /W{70}/u);
  page.unmount();
});

test("Today says when a mailbox could not be read for a day, or not once", async () => {
  const now = Date.parse("2026-12-25T02:00:00.000Z");
  for (const [lastCheckedAt, told] of [[null, true], ["2026-12-23T02:00:00.000Z", true], ["2026-12-25T01:00:00.000Z", false]] as const) {
    const { api } = host({ state: { mailboxes: [box({ problem: "network", lastCheckedAt })] } });
    const page = await show("MailFoundNotices", { api, now, offer: true });
    assert.equal(/me@qq\.com 读不了：没连上邮箱/u.test(page.root.text), told, String(lastCheckedAt));
    assert.doesNotMatch(page.root.text, /正在看新邮件/u);
    page.unmount();
  }
});
