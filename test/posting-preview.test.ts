import assert from "node:assert/strict";
import test from "node:test";

import { jobHint } from "../src/jd/job-hint.js";
import { emptyJdForm, fillFromText } from "../src/desktop/renderer/src/job-assets/jd-form.js";
import { fakePage, type FakeNode, loadComponent, mountSfc, registerSfc, settle } from "./support/tracker-sfc.js";
import { SAMPLES } from "./support/posting-samples.js";

registerSfc(["JobRepositoryJdDialog", "JdSourceHelp", "JdPicture", "JdPartChoices", "JdBatchChoices", "NoticePicture", "JdLinkList"]);

const CHAT = SAMPLES[0]!.text;
const created: Array<{ title: string; company: string | null; location: string | null; sourceUrl: string | null }> = [];
const opened: string[] = [];
let root!: FakeNode;

async function open(t: { after(run: () => void): void }, props: Record<string, unknown> = {}) {
  (globalThis as any).window = Object.assign((globalThis as any).window ?? {}, fakePage(() => root).window);
  (globalThis as any).document.documentElement = { classList: { contains: () => false } };
  (globalThis as any).window.coolto ??= {
    browser: { open: async (input: { url: string }) => { opened.push(input.url); return {}; } },
    jobAssets: {
      get: async () => ({ jds: [] }),
      pastedSource: async () => null,
      readJobPage: async () => { throw new Error("只允许 HTTPS"); },
      prepareJdCreate: async (input: (typeof created)[number]) => { created.push(input); return { id: String(created.length), duplicate: null }; },
      executeJdProposal: async (id: string) => ({ jdId: id }),
    },
  };
  const Dialog = await loadComponent("JobRepositoryJdDialog");
  const saved: any[][] = [];
  let closed = 0;
  const view = mountSfc(Dialog, { ...props, onClose: () => { closed += 1; }, onSave: (...input: any[]) => { saved.push(input); } });
  root = view.root;
  t.after(() => view.unmount());
  await settle();
  return {
    saved,
    closed: () => closed,
    parts: () => root.byClass("jd-batch-row"),
    tick: async (index: number) => { root.byClass("jd-batch-row")[index]!.byTag("input")[0]!.props.onChange({}); await settle(); },
    click: async (node: FakeNode) => { node.props.onClick({}); await settle(); await settle(); },
    paste: async (text: string) => {
      const area = root.byTag("textarea")[0]! as FakeNode & Record<string, unknown>;
      Object.assign(area, { selectionStart: 0, selectionEnd: area.value.length });
      area.props.onPaste({ target: area, preventDefault() { /* as a browser */ } });
      area.type(text);
      await new Promise((resolve) => { setTimeout(resolve, 5); });
      await settle();
    },
    /** The value and the handler of the field, as one key press does both. */
    type: async (index: number, text: string) => {
      const input = root.byTag("input").filter((node) => node.props.maxlength !== undefined)[index]!;
      input.type(text);
      input.props.onInput({ target: input });
      await settle();
    },
    fields: () => root.byTag("input").filter((input) => input.props.maxlength !== undefined),
    submit: () => { root.byTag("form")[0]!.props.onSubmit({ preventDefault() { /* as a browser */ } }); },
  };
}

const savedJobs = () => created.splice(0).map(({ title, company, location, sourceUrl }) => [title, company, location, sourceUrl]);
const label = (text: string) => root.byTag("button").find((button) => button.text.includes(text));
const FIRST = ["高级Go工程师", "沧海支付", "杭州", "https://jobs.example.com/a1"];
const THIRD = ["后端架构师", "微光科技", "上海", null];

test("each job of a pasted chat shows what will be saved, and one can be left out and taken back", async (t) => {
  const dialog = await open(t);
  await dialog.paste(CHAT);
  const [first, second, third] = dialog.parts().map((part) => part.text);
  assert.match(first!, /高级Go工程师.*沧海支付 · 杭州 · 35-50K·15薪.*jobs\.example\.com\/a1/u);
  assert.match(second!, /资深后端开发.*飞鸟云 · 深圳 · 40-55K/u);
  assert.match(third!, /后端架构师.*微光科技 · 上海 · 50-65K/u);
  assert.doesNotMatch(second! + third!, /example\.com/u);
  // One way to save, and no empty fields of a job nobody chose.
  assert.deepEqual([dialog.fields().length, root.byTag("button").filter((button) => button.props.class === "primary-button").length], [0, 1]);
  await dialog.tick(0);
  await dialog.tick(1);
  assert.equal(dialog.parts().length, 3, "a job left out by mistake is still there");
  await dialog.tick(0);
  await dialog.click(label("保存选中的 2 个")!);
  assert.deepEqual(savedJobs(), [FIRST, THIRD]);
});

test("Enter saves the listed jobs, and nothing when none is ticked", async (t) => {
  const dialog = await open(t);
  await dialog.paste(CHAT);
  dialog.submit();
  await settle(); await settle();
  assert.deepEqual([savedJobs().length, dialog.saved.length], [3, 0]);
  for (const index of [0, 1, 2]) await dialog.tick(index);
  dialog.submit();
  await settle();
  assert.deepEqual([savedJobs().length, dialog.saved.length], [0, 0]);
});

test("what is corrected in one job stays with that job and is saved with all of them", async (t) => {
  const dialog = await open(t);
  await dialog.paste("1. 后端开发工程师 深圳 30-50K\n2. 沧海支付 高级Go工程师 杭州 35-50K\n3. 测试工程师 上海 20-30K");
  await dialog.click(dialog.parts()[0]!.byTag("button")[0]!);
  await dialog.type(1, "飞鸟云");
  await dialog.click(dialog.parts()[2]!.byTag("button")[0]!);
  assert.deepEqual(dialog.fields().map((input) => input.value), ["测试工程师", "", "上海", ""], "the company of the first job is not the third one's");
  await dialog.click(dialog.parts()[1]!.byTag("button")[0]!);
  assert.equal(dialog.fields()[1]!.value, "沧海支付");
  assert.match(dialog.parts()[0]!.text, /飞鸟云 · 深圳/u);
  await dialog.click(label("全部存下")!);
  assert.deepEqual(savedJobs().map(([, company]) => company), ["飞鸟云", "沧海支付", null]);
});

test("the jobs that follow keep their corrections, and those left out do not follow", async (t) => {
  const dialog = await open(t);
  await dialog.paste(CHAT);
  await dialog.click(dialog.parts()[2]!.byTag("button")[0]!);
  await dialog.type(1, "微光智能");
  await dialog.click(dialog.parts()[0]!.byTag("button")[0]!);
  await dialog.tick(1);
  dialog.submit();
  const [input, rest] = dialog.saved[0]!;
  assert.doesNotMatch(input.rawText, /飞鸟云|微光/u);
  assert.deepEqual(rest.map((part: { title: string }) => part.title), ["后端架构师"]);
  const next = await open(t, { parts: rest });
  assert.equal(next.fields()[1]!.value, "微光智能");
});

test("a text that is one job after all can be saved as one", async (t) => {
  const dialog = await open(t);
  await dialog.paste(CHAT);
  await dialog.click(label("其实是一个岗位")!);
  assert.equal(dialog.parts().length, 0);
  await dialog.type(0, "后端岗位合集");
  root.byTag("textarea")[0]!.type(`${CHAT}\n谢谢`);
  await settle();
  assert.equal(dialog.parts().length, 0, "it is not split again while it is edited");
  dialog.submit();
  assert.deepEqual([dialog.saved[0]![0].title, dialog.saved[0]![0].rawText], ["后端岗位合集", `${CHAT}\n谢谢`]);
  await dialog.paste(CHAT);
  assert.equal(dialog.parts().length, 3, "the next text is read anew");
});

test("when every job was saved before, the form stays and says so", async (t) => {
  const dialog = await open(t);
  const api = (globalThis as any).window.coolto.jobAssets;
  const prepare = api.prepareJdCreate;
  api.prepareJdCreate = async () => ({ id: "x", duplicate: { jdId: "old" } });
  t.after(() => { api.prepareJdCreate = prepare; });
  await dialog.paste(CHAT);
  await dialog.click(label("全部存下")!);
  assert.match(root.text, /3 个之前存过/u);
  assert.equal(dialog.closed(), 0);
});

test("without a company the field asks for it, takes the cursor and lets Enter skip it", async (t) => {
  const dialog = await open(t);
  await dialog.paste("后端开发工程师\n北京\n岗位职责\n1. 写服务\n任职要求\n1. 本科");
  const company = dialog.fields()[1]!;
  assert.equal(company.props.placeholder, "没认出，填上或按回车跳过");
  assert.ok(company.focused > 0);
  dialog.submit();
  assert.deepEqual([dialog.saved[0]![0].title, dialog.saved[0]![0].company], ["后端开发工程师", null]);
});

test("a link that cannot be read can be opened in the built-in browser", async (t) => {
  const dialog = await open(t);
  await dialog.paste("http://jobs.example.com/1\nhttp://jobs.example.com/2");
  await dialog.click(root.byTag("button").find((button) => button.text.includes("读取 2 个链接"))!);
  const buttons = root.byTag("button").filter((button) => button.text.includes("在内置浏览器打开"));
  assert.equal(buttons.length, 2);
  await dialog.click(buttons[1]!);
  assert.deepEqual(opened, ["http://jobs.example.com/2"]);
});

test("the fields of several jobs take only what all of them say alike", () => {
  const form = fillFromText({ ...emptyJdForm(), rawText: CHAT }, new Set());
  assert.deepEqual([form.company, form.location, form.sourceUrl], ["", "", ""]);
  const same = fillFromText({ ...emptyJdForm(), rawText: SAMPLES.find(({ name }) => name === "codes per job")!.text }, new Set());
  assert.deepEqual([same.company, same.location], ["飞鸟云", "深圳"]);
});

test("jobs without a company are told apart by their city and what they say first", () => {
  const job = { title: "后端开发工程师", location: "北京", rawText: "后端开发工程师\n北京\n岗位职责\n1. 负责北辰科技核心业务系统的服务端设计与开发工作；" };
  assert.equal(jobHint(job), "北京 · 负责北辰科技核心业务系统的服务端设计与开发工作");
  assert.equal(jobHint({ title: "测试", rawText: "负责".repeat(30) }), `${"负责".repeat(15)}…`);
  assert.equal(jobHint({ title: "测试", location: null, rawText: "" }), "");
  assert.equal(jobHint({ title: "iOS开发", location: "北京", rawText: "2、北京 iOS开发 28-40K·14薪 https://jobs.example.com/ios" }), "北京 · 28-40K·14薪");
});
