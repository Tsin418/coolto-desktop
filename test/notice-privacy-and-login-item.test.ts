/**
 * A notification on a screen at work must be able to say nothing about the job hunt, and the start
 * with the computer is only ever written for an installed Coolto. The login item is a stand-in here.
 */
import assert from "node:assert/strict";
import test from "node:test";

const { TaskNotices } = await import("../src/desktop/main/agent-task/task-notices.js");
const { parseDesktopShellPrefs } = await import("../src/desktop/main/desktop-shell-prefs.js");
const { BACKGROUND_SWITCH, loginItem, startedInBackground } = await import("../src/desktop/main/login-item.js");
const { mailboxNoticeText } = await import("../src/desktop/main/mail-connections/mailbox/mailbox-notice-text.js");
const { setNoticesHidden } = await import("../src/desktop/main/notice-privacy.js");
const { reminderNoticeContent } = await import("../src/desktop/main/tracker/reminder-notice-content.js");
const { setHostLanguage } = await import("../src/desktop/main/host-language.js");

const at = new Date(Date.now() + 3 * 3_600_000).toISOString();
const application = { payload: { companyName: "青橙数科", roleName: "后端开发", status: "interviewing", offer: { replyBy: "2027-01-05" } } };
const ledger = {
  getEntity: (type: string, id: string) => type === "application" ? application
    : type === "interview_round" ? { payload: { id, roundNumber: 2, interviewType: "video", scheduledAt: at } }
    : { payload: { title: "给青橙数科交作业", dueAt: at } },
} as never;
const reminder = (id: string) => ({
  id, applicationId: "a", title: "问青橙数科的王工", remindAt: at, updatedAt: at, interviewRoundId: null, status: "scheduled",
}) as never;
const SECRET = /青橙|后端|王工|作业|面试|笔试|Offer|interview|offer/iu;
const content = () => ["interview:r1:day:1", "offer:a:2027-01-05", "due:t1:1", "own"]
  .map((id) => reminderNoticeContent(ledger, reminder(id), false));

test("with names hidden every system notification says a time and that something is planned", () => {
  setHostLanguage("zh-CN");
  setNoticesHidden(true);
  try {
    for (const text of content()) {
      assert.equal(text.title, "有一个日程");
      assert.doesNotMatch(`${text.title}\n${text.body}`, SECRET);
      assert.match(text.body, /\d/u);
    }
    const shown: Array<{ title: string; body: string }> = [];
    new TaskNotices((notice) => shown.push(notice), () => undefined)
      .taskChanged({ id: "t", status: "completed", goal: "去青橙数科投递", updatedAt: at } as never);
    assert.deepEqual([shown[0]!.title, shown[0]!.body], ["后台任务完成了", ""]);
    const mail = mailboxNoticeText([{ kind: "offer", companyName: "青橙数科", subject: "Offer", at: null, due: false } as never], "zh-CN", true);
    assert.deepEqual(mail, { title: "有一个日程", body: "打开 Coolto 查看" });
    setHostLanguage("en-US");
    assert.equal(content()[0]!.title, "Something on your schedule");
  } finally {
    setHostLanguage("zh-CN");
    setNoticesHidden(false);
  }
});

test("names are shown unless the user hid them, and a damaged setting hides nothing by surprise", () => {
  assert.match(content()[0]!.body, /青橙数科/u);
  assert.equal(parseDesktopShellPrefs({ hideNoticeNames: true }).hideNoticeNames, true);
  for (const raw of [undefined, {}, { hideNoticeNames: "yes" }]) assert.equal(parseDesktopShellPrefs(raw).hideNoticeNames, undefined);
});

function fakeApp(over: { isPackaged?: boolean; name?: string; switches?: string[] } = {}) {
  const written: unknown[] = [];
  let open = false;
  return {
    written,
    app: {
      isPackaged: over.isPackaged ?? true,
      getName: () => over.name ?? "Coolto",
      commandLine: { hasSwitch: (value: string) => (over.switches ?? []).includes(value) },
      getLoginItemSettings: () => ({ openAtLogin: open, executableWillLaunchAtLogin: open, wasOpenedAtLogin: open }),
      setLoginItemSettings: (settings: { openAtLogin?: boolean }) => { written.push(settings); open = Boolean(settings.openAtLogin); },
    } as never,
  };
}

test("only an installed Coolto offers to start with the computer, and it starts in the background", () => {
  for (const over of [{ isPackaged: false }, { name: "Coolto Local" }, { switches: ["user-data-dir"] }]) {
    const fake = fakeApp(over);
    const item = loginItem(fake.app, "win32");
    assert.equal(item.enabled(), undefined);
    item.set(true);
    assert.deepEqual(fake.written, [], JSON.stringify(over));
  }
  assert.equal(loginItem(fakeApp().app, "linux").enabled(), undefined);

  const fake = fakeApp();
  const item = loginItem(fake.app, "win32");
  assert.equal(item.enabled(), false);
  item.set(true);
  assert.equal(item.enabled(), true);
  assert.deepEqual(fake.written, [{ openAtLogin: true, args: [BACKGROUND_SWITCH] }]);
  assert.equal(startedInBackground(fake.app, "win32", ["Coolto.exe", BACKGROUND_SWITCH]), true);
  assert.equal(startedInBackground(fake.app, "win32", ["Coolto.exe"]), false);
  assert.equal(startedInBackground(fake.app, "darwin", []), true);
  assert.equal(startedInBackground(fakeApp().app, "darwin", []), false);
  assert.equal(startedInBackground(fakeApp({ isPackaged: false }).app, "win32", [BACKGROUND_SWITCH]), false);
});
