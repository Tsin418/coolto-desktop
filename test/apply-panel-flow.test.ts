import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";

import { ref } from "vue";

import { parseMessage } from "../src/desktop/main/apply/apply-ipc-validation.js";
import { mountComposable, settle } from "./support/renderer-mount.js";

const calls: Array<[string, any]> = [];
const answers: Record<string, any> = {};
const note = (name: string, value?: unknown) => async (input: any) => {
  calls.push([name, structuredClone(input)]);
  const answer = answers[name] ?? value;
  if (answer instanceof Error) throw answer;
  return typeof answer === "function" ? answer(input) : answer;
};
(globalThis as any).document = { documentElement: { classList: { contains: () => false } } };
let clipboard: string[] = [];
Object.defineProperty(globalThis, "navigator", { configurable: true, value: {
  language: "zh-CN", clipboard: { writeText: async (text: string) => { clipboard.push(text); } },
} });
const leaving = new Set<() => void>();
(globalThis as any).window = {
  addEventListener: (name: string, listener: () => void) => { if (name === "beforeunload") leaving.add(listener); },
  removeEventListener: (name: string, listener: () => void) => { if (name === "beforeunload") leaving.delete(listener); },
  coolto: {
    apply: {
      saveMessage: note("saveMessage"), write: note("write"), cancelWrite: note("cancelWrite"),
      saveChoice: note("saveChoice", undefined), exportResume: note("exportResume", { filename: "林溪-产品经理.pdf" }), showExport: note("showExport"), copyExport: note("copyExport"), openMail: note("openMail", { withBody: true }),
    },
    browser: { open: note("browser") },
    shell: { openExternal: note("openExternal") },
    applications: { prepareCreate: note("prepareCreate", { id: "p", duplicate: null }), executeProposal: note("executeProposal", { id: "app-1" }) },
  },
};
const base = "../src/desktop/renderer/src/apply/";
const openFormsModule = "../src/desktop/renderer/src/app/open-forms.js";
const { useApplyText } = await import(`${base}use-apply-text.js`) as any;
const { useApplyActions } = await import(`${base}use-apply-actions.js`) as any;

const PLAIN = { subject: "", body: "默认" };
const JD = {
  id: "job", title: "产品经理", company: "星河", targetRole: null, sourceUrl: "https://jobs.example.com/1", applications: [] as any[],
  delivery: { email: "hr@example.com" },
};
const RESUME = { title: "我的简历", choice: { kind: "file", id: "f" } };

beforeEach(() => { calls.length = 0; clipboard = []; for (const key of Object.keys(answers)) delete answers[key]; });

function panel(way = "chat", over: { job?: object; resume?: object | null } = {}) {
  const out = { recorded: [] as string[] };
  const mounted = mountComposable(() => {
    const chosen = ref(way);
    const resume = ref(over.resume === null ? undefined : { ...RESUME, ...over.resume });
    const ready = ref({
      draft: { messages: {} }, templates: { web: PLAIN, chat: PLAIN, email: { subject: "应聘-[到岗时间]", body: "默认" }, referral: PLAIN, offline: PLAIN },
    });
    const text = useApplyText({ jdId: "job", way: chosen, resume: ref(RESUME.choice), ready });
    const actions = useApplyActions({
      job: ref({ ...JD, ...over.job }), way: chosen, resume, text, jobName: ref("产品经理"), attachmentName: ref("林溪-产品经理"), recipient: ref("hr@example.com"),
      recorded: (id: string) => out.recorded.push(id),
    });
    return { text, actions, way: chosen, ready, resume };
  });
  return { ...mounted.result as any, ...out, unmount: mounted.unmount };
}
const named = (name: string) => calls.filter(([call]) => call === name).map(([, input]) => input);

test("what the user types is saved before the page goes away, and nothing else is", async () => {
  const page = panel();
  assert.equal(page.text.text.value.body, "默认");
  page.unmount();
  await settle();
  assert.equal(named("saveMessage").length, 0, "the plain text is not the user's");

  const typed = panel();
  typed.text.edit({ body: "我自己写的" });
  typed.unmount();
  await settle();
  assert.deepEqual(named("saveMessage"), [
    { jdId: "job", way: "chat", message: { subject: null, body: "我自己写的", by: "user", sources: [], doubts: [] } },
  ]);
});

test("a text saved before can be edited again: what is sent is what the app accepts", async () => {
  const page = panel();
  page.ready.value = { ...page.ready.value, draft: { messages: { chat: {
    subject: null, body: "上次写的", by: "user", sources: [{ id: "e", title: "远山" }], doubts: [], updatedAt: "2026-12-01T00:00:00.000Z",
  } } } };
  page.text.edit({ body: "这次改过" });
  await page.text.flush();
  assert.equal(parseMessage(named("saveMessage").at(-1)).message!.body, "这次改过");
  page.unmount();
});

test("quitting right after typing sends the words first", async () => {
  const page = panel();
  page.text.edit({ body: "刚打完" });
  for (const listener of leaving) listener();
  await settle();
  assert.equal(named("saveMessage").at(-1).message.body, "刚打完");
  page.unmount();
  assert.equal(leaving.size, 0);
});

test("words that could not be saved are asked about before quitting and are there when the job is opened again", async () => {
  const { OpenForms } = await import(openFormsModule) as any;
  const forms = new OpenForms();
  answers.saveMessage = new Error("disk full");
  const page = panel();
  page.text.edit({ body: "写了很久的自荐信" });
  assert.deepEqual(forms.titles(), [], "still on its way");
  const sent = page.text.flush();
  assert.deepEqual(forms.titles(), ["去投递"], "a slow disk may keep it from being saved in time");
  await sent;
  assert.deepEqual(forms.titles(), ["去投递"]);
  page.unmount();
  await settle();
  assert.deepEqual(forms.titles(), ["去投递"], "closing the panel does not save it");

  delete answers.saveMessage;
  const again = panel();
  assert.equal(again.text.text.value.body, "写了很久的自荐信");
  await settle();
  answers.saveMessage = new Error("disk full");
  again.text.edit({ body: "写了很久的自荐信" });
  await again.text.flush();
  assert.equal(again.text.error.value, "disk full");
  delete answers.saveMessage;
  await again.text.flush();
  assert.equal(again.text.error.value, "", "it is saved now");
  assert.equal(named("saveMessage").at(-1).message.body, "写了很久的自荐信");
  assert.deepEqual(forms.titles(), []);
  again.unmount();
  await settle();
});

test("a text the model wrote can be taken back, and a doubt goes when its words go", async () => {
  answers.write = { body: "转化提升 45%", sources: [{ id: "e", title: "远山" }], doubts: ["45"] };
  const page = panel();
  page.text.edit({ body: "我自己写的" });
  await page.text.write("");
  assert.equal(page.text.text.value.body, "转化提升 45%");
  assert.deepEqual(page.text.text.value.doubts, ["45"]);
  page.text.undo();
  assert.equal(page.text.text.value.body, "我自己写的");
  await page.text.write("");
  page.text.edit({ body: "转化有提升" });
  assert.deepEqual(page.text.text.value.doubts, []);
  page.unmount();
});

test("the user's own text can still be brought back after a change to the new one", async () => {
  answers.write = { body: "模型写的", sources: [], doubts: [] };
  const page = panel("email");
  page.text.edit({ subject: "应聘-林溪-随时" });
  page.text.edit({ body: "我花了十分钟写的" });
  await page.text.write("");
  page.text.edit({ body: "模型写的。" });
  page.text.edit({ subject: "应聘-林溪-两周内" });
  assert.equal(page.text.canUndo.value, true);
  page.text.undo();
  assert.equal(page.text.text.value.body, "我花了十分钟写的");
  assert.equal(page.text.text.value.subject, "应聘-林溪-两周内", "the subject is not part of what was replaced");
  page.text.undo();
  assert.equal(page.text.text.value.body, "模型写的。", "and nothing is lost the other way either");
  page.text.usePlain();
  assert.deepEqual([page.text.text.value.body, page.text.text.value.subject], ["默认", "应聘-林溪-两周内"]);
  page.unmount();
});

test("a subject or a text nobody changed follows the corrected posting", async () => {
  const page = panel("email");
  const corrected = { subject: "林溪-产品经理", body: "新的默认" };
  page.text.edit({ body: "我自己写的" });
  page.ready.value = { ...page.ready.value, templates: { ...page.ready.value.templates, email: corrected } };
  assert.deepEqual([page.text.text.value.subject, page.text.text.value.body], ["林溪-产品经理", "我自己写的"]);
  page.unmount();
  await settle(); // saved by now, so the other panel does not pick it up
  const other = panel("email");
  other.text.edit({ subject: "应聘-林溪" });
  other.ready.value = { ...other.ready.value, templates: { ...other.ready.value.templates, email: corrected } };
  assert.deepEqual([other.text.text.value.subject, other.text.text.value.body], ["应聘-林溪", "新的默认"]);
  assert.equal(other.text.own.value, false, "the default text is still in use");
  other.unmount();
});

test("an answer that comes after a stop changes nothing", async () => {
  let answer!: (value: object) => void;
  answers.write = () => new Promise((resolve) => { answer = resolve; });
  const page = panel();
  const writing = page.text.write("更正式");
  await settle();
  page.text.stop();
  answer({ body: "太晚了", sources: [], doubts: [] });
  await writing;
  assert.equal(page.text.text.value.body, "默认");
  assert.equal(named("cancelWrite").length, 1);
  assert.equal(named("write")[0].current, "默认", "a wish is about the text that is there");
  page.unmount();
});

test("chat copies the text and opens the job; the form opens the page only", async () => {
  const chat = panel("chat");
  await chat.actions.start();
  assert.deepEqual([clipboard, named("browser")[0].url], [["默认"], JD.sourceUrl]);
  assert.match(chat.actions.done.value, /由你发送/u);
  chat.unmount();
  const web = panel("web");
  await web.actions.start();
  assert.equal(clipboard.length, 1);
  assert.equal(named("browser").length, 2);
  web.unmount();
});

test("a mail gets the named file first, and a text too long for the link goes to the clipboard", async () => {
  const page = panel("email");
  page.text.edit({ subject: "应聘-林溪", body: "字".repeat(600) });
  await page.actions.start();
  assert.deepEqual(calls.map(([name]) => name).filter((name) => !name.startsWith("save")), ["exportResume", "showExport", "openMail"]);
  assert.equal(named("exportResume")[0].name, "林溪-产品经理");
  assert.equal(named("openMail")[0].to, "hr@example.com");
  assert.equal(clipboard[0]!.length, 600);
  assert.match(page.actions.done.value, /请粘贴到邮件里.*林溪-产品经理\.pdf.*由你发送/u);
  page.unmount();
});

test("a short mail leaves the resume on the clipboard, to be pasted as the attachment", async () => {
  const page = panel("email");
  page.text.edit({ subject: "应聘-林溪", body: "您好" });
  await page.actions.start();
  assert.deepEqual(calls.map(([name]) => name).filter((name) => !name.startsWith("save")),
    ["exportResume", "copyExport", "showExport", "openMail"]);
  assert.deepEqual(clipboard, [], "no text replaces the file on the clipboard");
  assert.match(page.actions.done.value, /林溪-产品经理\.pdf 已复制.*(?:Ctrl\+V|⌘V).*由你发送/u);
  page.unmount();
});

test("where the file cannot be copied it is dragged in, as before", async () => {
  answers.copyExport = new Error("no");
  const page = panel("email");
  page.text.edit({ subject: "应聘-林溪", body: "您好" });
  await page.actions.start();
  assert.match(page.actions.done.value, /拖进邮件作为附件/u);
  assert.equal(page.actions.error.value, "");
  page.unmount();
});

test("the record of a referral keeps who referred and the code", async () => {
  const { appliedRecord } = await import(`${base}apply-ways.js`) as any;
  const record = appliedRecord(JD, "referral", undefined, new Date(), { contact: "王同学", code: "NT2026" });
  assert.equal(record.contact, "王同学");
  assert.equal(record.referralCode, "NT2026");
  assert.equal("referralCode" in appliedRecord(JD, "web", undefined, new Date()), false);
});

test("a mail with a part that is not filled in waits for a second click", async () => {
  const page = panel("email");
  await page.actions.start();
  assert.match(page.actions.error.value, /还没填好：\[到岗时间\]/u);
  assert.equal(named("openMail").length, 0);
  assert.equal(named("exportResume").length, 0);
  await page.actions.start();
  assert.equal(named("openMail").length, 1, "brackets may be meant");
  page.unmount();
});

test("a failed step says why and is not taken for applying", async () => {
  answers.exportResume = new Error("Error invoking remote method 'apply:export-resume': Error: 磁盘空间不足，没有存成");
  const page = panel("email");
  page.text.edit({ subject: "应聘-林溪" });
  await page.actions.start();
  assert.equal(page.actions.error.value, "磁盘空间不足，没有存成");
  assert.equal(named("openMail").length, 0);
  assert.equal(page.actions.started.value, false);
  page.unmount();
});

test("one click records the application, and a second one for the same job is asked about", async () => {
  const page = panel("email");
  await page.actions.recordApplied(false);
  assert.deepEqual(page.recorded, ["app-1"]);
  const [sent] = named("prepareCreate");
  assert.deepEqual([sent.jdId, sent.resumeFileId, sent.companyName, sent.deliveryMethod], ["job", "f", "星河", "email_fill"]);
  page.unmount();

  const again = panel("chat", { job: { applications: [{ appliedAt: "2026-12-20T00:00:00.000Z" }] } });
  await again.actions.recordApplied(false);
  assert.deepEqual(again.recorded, []);
  assert.equal(again.actions.repeated.value, "2026-12-20T00:00:00.000Z");
  await again.actions.recordApplied(true);
  assert.deepEqual(again.recorded, ["app-1"]);
  again.unmount();
});

test("copying works while a resume is exported, and the copy of another resume is not offered", async () => {
  let printed!: (value: object) => void;
  answers.exportResume = () => new Promise((resolve) => { printed = resolve; });
  const page = panel("web");
  const exporting = page.actions.exportResume();
  await settle();
  await page.actions.copy("常用回答");
  assert.deepEqual(clipboard, ["常用回答"]);
  assert.equal(page.actions.busy.value, "export");
  printed({ filename: "a.pdf" });
  await exporting;
  assert.equal(page.actions.exported.value, "a.pdf");
  page.resume.value = { title: "另一份", choice: { kind: "library", id: "r" } };
  await settle();
  assert.equal(page.actions.exported.value, "", "it would show the file of the resume chosen before");
  assert.equal(page.actions.done.value, "");
  page.unmount();
});

test("a link the system browser is not given says so", async () => {
  answers.openExternal = new Error("Error invoking remote method 'shell:open-external': Error: 这里只能打开 https 开头的链接，可以复制后自己到浏览器里打开");
  const page = panel("web", { job: { sourceUrl: "http://jobs.example.com/1" } });
  await page.actions.openOutside();
  assert.match(page.actions.error.value, /只能打开 https/u);
  page.unmount();
});

test("applying without a resume is recorded as well", async () => {
  const page = panel("referral");
  page.resume.value = undefined;
  await page.actions.recordApplied(false);
  assert.deepEqual(page.recorded, ["app-1"]);
  const [sent] = named("prepareCreate");
  assert.deepEqual(["resumeId" in sent, "resumeFileId" in sent, sent.deliveryMethod], [false, false, "referral"]);
  page.unmount();
});

test("without a company the panel asks for the name and then records", async () => {
  const page = panel("offline", { job: { company: null } });
  await page.actions.recordApplied(false);
  assert.equal(page.actions.company.value, "", "the field is shown");
  assert.equal(named("prepareCreate").length, 0);
  page.actions.company.value = " 青禾 ";
  await page.actions.recordApplied(false);
  const [sent] = named("prepareCreate") as any[];
  assert.deepEqual([sent.companyName, sent.roleName], ["青禾", "产品经理"]);
  assert.equal(page.recorded.length, 1);
  page.unmount();
});
