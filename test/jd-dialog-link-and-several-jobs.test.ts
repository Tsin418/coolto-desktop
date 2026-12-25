import assert from "node:assert/strict";
import test from "node:test";

import { splitPostings } from "../src/jd/several-postings.js";
import { fakePage, type FakeNode, loadComponent, mountSfc, registerSfc, settle } from "./support/tracker-sfc.js";

registerSfc(["JobRepositoryJdDialog", "JdSourceHelp", "JdPicture", "JdPartChoices", "JdBatchChoices", "NoticePicture"]);

const PAGE = {
  sourceUrl: "https://careers.fieldmoss.io/jobs/7", title: "Data Engineer", company: "Fieldmoss", location: "Utrecht",
  rawText: "Data Engineer\nFieldmoss\nRequirements\n- SQL", required: ["SQL"], preferred: [],
};
const SEVERAL = `公司名称：杭州云杉仓配有限公司

一、前端开发工程师 2名
任职要求：
1、熟悉Vue

二、测试工程师 1名
任职要求：
1、熟悉接口测试

三、仓储主管
任职要求：
1、3年经验`;

let answer: (url: string) => Promise<unknown> = async () => PAGE;
const asked: string[] = [];
let root!: FakeNode;

async function open(t: { after(run: () => void): void }, props: Record<string, unknown> = {}) {
  (globalThis as any).window = Object.assign((globalThis as any).window ?? {}, fakePage(() => root).window);
  (globalThis as any).window.coolto ??= { jobAssets: { get: async () => ({ jds: [] }), readJobPage: (url: string) => { asked.push(url); return answer(url); } } };
  const Dialog = await loadComponent("JobRepositoryJdDialog");
  const saved: any[][] = [];
  const view = mountSfc(Dialog, { ...props, onSave: (...input: any[]) => { saved.push(input); } });
  root = view.root;
  t.after(() => view.unmount());
  await settle();
  const button = (label: string) => root.byTag("button").find((node) => node.text.includes(label));
  return {
    saved, button,
    press: async (label: string) => { button(label)!.props.onClick({}); await settle(); await settle(); },
    submit: () => { root.byTag("form")[0]!.props.onSubmit({ preventDefault() { /* as a browser */ } }); },
    paste: async (text: string) => {
      const area = root.byTag("textarea")[0]! as FakeNode & Record<string, unknown>;
      Object.assign(area, { selectionStart: 0, selectionEnd: area.value.length });
      area.props.onPaste({ target: area });
      area.type(text);
      await new Promise((resolve) => { setTimeout(resolve, 5); });
      await settle();
    },
  };
}

test("a link in place of the description is read into the form, and nothing is saved by itself", async (t) => {
  answer = async () => PAGE;
  const dialog = await open(t);
  assert.equal(dialog.button("读取这个链接"), undefined);
  await dialog.paste(PAGE.sourceUrl);
  await dialog.press("读取这个链接");
  assert.deepEqual(asked.splice(0), [PAGE.sourceUrl]);
  assert.match(root.text, /已从网页读取，请核对后保存/u);
  assert.equal(dialog.saved.length, 0);
  dialog.submit();
  const [input, rest] = dialog.saved[0]!;
  assert.deepEqual([input.title, input.company, input.location, input.sourceUrl, input.rawText, input.required, rest],
    [PAGE.title, PAGE.company, PAGE.location, PAGE.sourceUrl, PAGE.rawText, PAGE.required, []]);
  root.byTag("textarea")[0]!.type("https://jobs.example.com/8");
  await settle();
  dialog.submit();
  assert.deepEqual([dialog.saved[1]![0].title, dialog.saved[1]![0].required], ["", []], "nothing of the page before is left");
});

test("a page that cannot be read says so and can be opened in the built-in browser", async (t) => {
  answer = async () => { throw new Error("Error invoking remote method 'job-assets:read-job-page': Error: 这个页面要登录后才能看。请在内置浏览器登录后打开，或直接粘贴正文"); };
  const dialog = await open(t);
  await dialog.paste("https://jobs.example.com/7");
  await dialog.press("读取这个链接");
  assert.match(root.text, /这个页面要登录后才能看/u);
  assert.doesNotMatch(root.text, /Error invoking/u);
  assert.ok(dialog.button("在内置浏览器打开"));
  answer = async () => { throw new Error("不能抓取内网或本机地址"); };
  await dialog.press("再试一次");
  assert.equal(dialog.button("在内置浏览器打开"), undefined, "a refused address is not opened another way");
  assert.ok(dialog.button("再试一次"));
  root.byTag("textarea")[0]!.type("https://jobs.example.com/8");
  await settle();
  assert.doesNotMatch(root.text, /登录/u, "nothing is said about a link that was not read");
  assert.ok(dialog.button("读取这个链接"));
  await dialog.paste("公司：青橙数科\n岗位：数据分析师");
  assert.equal(dialog.button("在内置浏览器打开"), undefined);
});

test("a page with a list of jobs offers them, and the chosen one is read", async (t) => {
  answer = async (url) => url.endsWith("/2") ? { ...PAGE, sourceUrl: url, title: "Planner" }
    : { ...PAGE, title: "", rawText: "", required: [], sourceUrl: "", notice: "这个页面有多个岗位。请选择要保存的，或直接粘贴正文",
      jobs: ["Fitter", "Planner"].map((title, index) => ({ title, url: `https://careers.fieldmoss.io/jobs/${index + 1}` })) };
  const dialog = await open(t);
  await dialog.paste("https://careers.fieldmoss.io/jobs");
  await dialog.press("读取这个链接");
  await dialog.press("Planner");
  dialog.submit();
  assert.deepEqual([dialog.saved[0]![0].title, dialog.saved[0]![0].sourceUrl], ["Planner", "https://careers.fieldmoss.io/jobs/2"]);
});

test("a text with several jobs mixes nothing: one is chosen, the others follow", async (t) => {
  const dialog = await open(t);
  await dialog.paste(SEVERAL);
  assert.match(root.text, /认出 3 个岗位/u);
  assert.deepEqual(root.byTag("input").filter((input) => input.props.maxlength !== undefined), [], "no field of a job nobody chose");
  await dialog.press("测试工程师");
  dialog.submit();
  const [input, rest] = dialog.saved[0]!;
  assert.deepEqual([input.title, input.company, input.required], ["测试工程师", "杭州云杉仓配有限公司", ["熟悉接口测试"]]);
  assert.doesNotMatch(input.rawText, /Vue|仓储主管/u);
  assert.deepEqual(rest.map(({ title }: { title: string }) => title), ["前端开发工程师", "仓储主管"]);

  const next = await open(t, { parts: rest });
  assert.match(root.text, /还有 2 个岗位，正在填写“前端开发工程师”/u);
  next.submit();
  assert.deepEqual([next.saved[0]![0].required, next.saved[0]![1].length], [["熟悉Vue"], 1]);
});

test("one job is never taken for several", () => {
  for (const text of [
    "数据分析师\n25-40K\n岗位名称：数据分析师\n任职要求：\n1、SQL\n相似职位\n数据工程师\n任职要求：Spark",
    "产品经理\n星河科技\n岗位职责：\n1、与研发工程师合作\n任职要求：\n1、3年以上产品经理经验\n汇报对象：运营总监",
    "Data Engineer\nYou work with\n- Product Manager\n- Designer\nRequirements\n- SQL\nReports to: Head of Data",
  ]) assert.deepEqual(splitPostings(text), [], text);
  assert.deepEqual(splitPostings("【岗位一】Java工程师\n【任职要求】\n1. 本科\n【岗位二】运维工程师\n【任职要求】\n1. Linux").map(({ title }) => title),
    ["Java工程师", "运维工程师"]);
});

test("a requirement that ends like a job name does not cut the job, and long text is split at once", () => {
  const item = "测试主管\n岗位职责：\n1、负责测试\n2、配合研发工程师\n任职要求：\n1、熟悉接口测试";
  assert.deepEqual(splitPostings(item), []);
  const list = "- 前端开发工程师\n岗位职责\n- 写页面\n- 测试工程师\n岗位职责\n- 写用例";
  assert.deepEqual(splitPostings(list).map(({ title }) => title), ["前端开发工程师", "测试工程师"]);
  for (const unit of ["产品经理\n", "任职要求：\n", "产品经理\n任职要求：\n", "- 产品经理\n任职要求：A\n", "\n"]) {
    const started = performance.now();
    splitPostings(unit.repeat(Math.ceil(50_000 / unit.length)));
    assert.ok(performance.now() - started < 700, JSON.stringify(unit));
  }
});

test("the jobs of a pasted list are all saved with one click, and one saved before is left alone", async (t) => {
  const prepared: string[] = [];
  const executed: string[] = [];
  (globalThis as any).window = Object.assign((globalThis as any).window ?? {}, fakePage(() => root).window);
  const api = (globalThis as any).window.coolto.jobAssets;
  api.prepareJdCreate = async (input: { title: string }) => {
    prepared.push(input.title);
    return { id: input.title, ...(input.title === "运营专员" ? { duplicate: { jdId: "old" } } : {}) };
  };
  api.executeJdProposal = async (id: string) => { executed.push(id); return { jdId: id }; };
  const dialog = await open(t);
  await dialog.paste("招聘岗位：产品经理、运营专员、前端开发工程师");
  await dialog.press("全部存下（3 个）");
  assert.deepEqual([prepared, executed], [["产品经理", "运营专员", "前端开发工程师"], ["产品经理", "前端开发工程师"]]);
});

// Pasting it was the request: the text is read on this computer without a second button.
test("a pasted screenshot is read at once, can be tried again, and a copied table keeps its text", async (t) => {
  (globalThis as any).window = Object.assign((globalThis as any).window ?? {}, fakePage(() => root).window);
  const material = (globalThis as any).window.coolto.material ??= {};
  let reads = 0;
  material.readPicture = async () => {
    reads += 1;
    if (reads === 1) throw new Error("图片里没有识别出文字，请换一张更清楚的截图");
    return "岗位：产品经理\n任职要求\n会写文档";
  };
  material.cancelReadPicture = async () => undefined;
  const dialog = await open(t);
  const paste = (text: string) => {
    let kept = true;
    const area = root.byTag("textarea")[0]! as FakeNode & Record<string, unknown>;
    Object.assign(area, { selectionStart: 0, selectionEnd: 0 });
    area.props.onPaste({
      target: area, preventDefault: () => { kept = false; },
      clipboardData: { files: [new File(["x"], "shot.png", { type: "image/png" })], getData: () => text },
    });
    return kept;
  };
  assert.equal(paste("岗位\t地点\n产品经理\t上海"), true, "the browser pastes the text of the table");
  await settle();
  assert.equal(reads, 0);
  assert.equal(paste(""), false);
  await settle();
  assert.equal(reads, 1, "read without being asked twice");
  assert.equal(dialog.button("识别图片里的文字"), undefined);
  await dialog.press("重新识别");
  assert.equal(reads, 2);
  assert.match(String((root.byTag("textarea")[0] as unknown as { value: string }).value), /产品经理/u);
});

test("two entries of one list that share a name are both saved", async (t) => {
  const executed: string[] = [];
  (globalThis as any).window = Object.assign((globalThis as any).window ?? {}, fakePage(() => root).window);
  const api = (globalThis as any).window.coolto.jobAssets;
  // As the library answers: the second is "similar" to the first, which this very run saved.
  api.prepareJdCreate = async () => ({ id: `p${executed.length}`, ...(executed.length ? { duplicate: { jdId: "jd-p0" } } : {}) });
  api.executeJdProposal = async (id: string) => { executed.push(id); return { jdId: `jd-${id}` }; };
  const dialog = await open(t);
  await dialog.paste("公司\t岗位\t地点\n蓝鲸科技\t产品经理\t上海\n蓝鲸科技\t产品经理\t北京");
  await dialog.press("全部存下（2 个）");
  assert.deepEqual(executed, ["p0", "p1"]);
});
