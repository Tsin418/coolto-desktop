import assert from "node:assert/strict";
import test from "node:test";

import { jobHint } from "../src/jd/job-hint.js";
import { emptyJdForm, fillFromText } from "../src/desktop/renderer/src/job-assets/jd-form.js";
import { fakePage, type FakeNode, loadComponent, mountSfc, registerSfc, settle, stub } from "./support/tracker-sfc.js";
import { SAMPLES } from "./support/posting-samples.js";

registerSfc(["JobRepositoryJdDialog", "JdSourceHelp", "JdPicture", "JdPartChoices", "JdBatchChoices", "NoticePicture", "JdLinkList"]);

const CHAT = SAMPLES[0]!.text;
const created: Array<{ title: string; company: string | null; location: string | null; sourceUrl: string | null }> = [];
const opened: string[] = [];
let root!: FakeNode;

async function open(t: { after(run: () => void): void }) {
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
  const view = mountSfc(Dialog, { onSave: (...input: any[]) => { saved.push(input); } });
  root = view.root;
  t.after(() => view.unmount());
  await settle();
  return {
    saved,
    parts: () => root.byClass("jd-part"),
    click: async (node: FakeNode) => { node.props.onClick({}); await settle(); await settle(); },
    paste: async (text: string) => {
      const area = root.byTag("textarea")[0]! as FakeNode & Record<string, unknown>;
      Object.assign(area, { selectionStart: 0, selectionEnd: area.value.length });
      area.props.onPaste({ target: area, preventDefault() { /* as a browser */ } });
      area.type(text);
      await new Promise((resolve) => { setTimeout(resolve, 5); });
      await settle();
    },
    fields: () => root.byTag("input").filter((input) => input.props.maxlength !== undefined),
    submit: () => { root.byTag("form")[0]!.props.onSubmit({ preventDefault() { /* as a browser */ } }); },
  };
}

test("each job of a pasted chat shows what will be saved, and one can be left out", async (t) => {
  const dialog = await open(t);
  await dialog.paste(CHAT);
  const [first, second, third] = dialog.parts().map((part) => part.text);
  assert.match(first!, /高级Go工程师.*沧海支付 · 杭州 · 35-50K·15薪.*jobs\.example\.com\/a1/u);
  assert.match(second!, /资深后端开发.*飞鸟云 · 深圳 · 40-55K/u);
  assert.match(third!, /后端架构师.*微光科技 · 上海 · 50-65K/u);
  assert.doesNotMatch(second! + third!, /example\.com/u);
  // Nothing of one job stands in the form before a job is chosen.
  assert.deepEqual(dialog.fields().map((input) => input.value), ["", "", "", ""]);
  await dialog.click(dialog.parts()[1]!.byTag("button")[1]!);
  assert.equal(dialog.parts().length, 2);
  await dialog.click(root.byTag("button").find((button) => button.text.includes("全部存下"))!);
  assert.deepEqual(created.splice(0).map(({ title, company, location, sourceUrl }) => [title, company, location, sourceUrl]), [
    ["高级Go工程师", "沧海支付", "杭州", "https://jobs.example.com/a1"], ["后端架构师", "微光科技", "上海", null],
  ]);
});

test("down to one job, the form holds that job and nothing of the others", async (t) => {
  const dialog = await open(t);
  await dialog.paste(CHAT);
  await dialog.click(dialog.parts()[0]!.byTag("button")[1]!);
  await dialog.click(dialog.parts()[0]!.byTag("button")[1]!);
  assert.deepEqual(dialog.fields().map((input) => input.value), ["后端架构师", "微光科技", "上海", ""]);
  dialog.submit();
  assert.doesNotMatch(dialog.saved[0]![0].rawText, /飞鸟云|沧海|example/u);
});

test("without a company the field asks for it, takes the cursor and lets Enter skip it", async (t) => {
  const dialog = await open(t);
  await dialog.paste("后端开发工程师\n北京\n岗位职责\n1. 写服务\n任职要求\n1. 本科");
  assert.equal(stub("DialogMissing").note, "没认出公司：填上好区分，直接按回车可跳过。");
  const company = dialog.fields()[1]!;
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
});
