import assert from "node:assert/strict";
import test from "node:test";

import { validateToolArguments } from "@earendil-works/pi-ai";

import { createActionApprovalManager } from "../src/actions/create-action-approvals.js";
import { chatUrlBlockReason } from "../src/agent-task/chat-url-policy.js";
import type { PageSnapshot } from "../src/browser/types.js";
import { ExperienceImportProposalStore } from "../src/import/proposal-store.js";
import { JdProposalStore } from "../src/jd/proposal-store.js";
import type { JobTextSources } from "../src/tools/jd-import-source.js";
import { createPrepareJdImportTool } from "../src/tools/prepare-jd-import.js";

// The model copied every posting into the call: as long as the posting, and not always word for word.
// Now it says where the text is, and the host takes it from there.
const ONE = "星河科技招聘\n岗位名称：后端开发工程师\n工作地点：深圳\n岗位职责：\n1. 负责订单系统的设计；\n任职要求：\n1. 熟悉 Go 或 Java，三年以上经验；\n2. 熟悉 MySQL；\n加分项：\n1. 有支付经验优先";
const OTHER = "岗位名称：测试工程师\n公司：蓝鲸软件\n岗位职责：\n1. 编写自动化用例；\n任职要求：\n1. 熟悉 Playwright；";
const page = (over: Partial<PageSnapshot> = {}): PageSnapshot => ({
  url: "https://jobs.example/42?utm_source=x", title: "后端开发工程师 - 星河科技", metaDescription: "", ogTitle: "",
  ogDescription: "", text: ONE, textTruncated: false, formFields: [], headings: ["后端开发工程师"], ...over,
});

function setup(sources: JobTextSources) {
  const store = new JdProposalStore();
  const approvals = createActionApprovalManager({
    experienceWriter: { createExperience: async () => { throw new Error("not used"); } },
    importProposalStore: new ExperienceImportProposalStore(),
    jdWriter: { createJd: async () => { throw new Error("not used"); } },
    jdProposalStore: store,
  });
  const tool = createPrepareJdImportTool(store, approvals, undefined, sources);
  const run = async (args: Record<string, unknown>) => {
    const params = validateToolArguments(tool, { type: "toolCall", id: "c", name: tool.name, arguments: args });
    return (await tool.execute("c", params as never)).details as Record<string, any>;
  };
  return { approvals, run, store };
}

test("a pasted job is taken from the message as it stands, without the request above it", async () => {
  const { run, store } = setup({ messages: () => [`帮我保存这个岗位：\n${ONE}\n\n<jd_reference>\nx\n</jd_reference>`, "谢谢"] });
  const result = await run({ company: "星河科技" });
  const [job] = store.undecided();
  assert.equal(job!.rawText, ONE);
  assert.deepEqual([job!.title, job!.company, job!.location, job!.sourceKind], ["后端开发工程师", "星河科技", "深圳", "pasted"]);
  assert.deepEqual(job!.requirements.map(({ text, importance }) => [text, importance]), [
    ["负责订单系统的设计", "high"], ["熟悉 Go 或 Java，三年以上经验", "high"], ["熟悉 MySQL", "high"], ["有支付经验优先", "medium"]]);
  assert.equal(result.requirementsCount, 4);
});

test("the first words of a line are enough to classify it", async () => {
  const { run, store } = setup({ messages: () => [ONE] });
  await run({ title: "后端开发工程师", requirements: [
    { text: "熟悉 Go", category: "technology", importance: "high", keywords: ["Go", "Java"] },
    { text: "负责订单系统", category: "responsibility" },
  ] });
  const [duty, go, mysql] = store.undecided()[0]!.requirements;
  assert.deepEqual([duty!.v2Category, go!.text, go!.keywords, go!.v2Category, mysql!.category],
    ["responsibility", "熟悉 Go 或 Java，三年以上经验", ["Go", "Java"], "technology", "other"]);
});

test("a posting without a list keeps the requirements the model read out of it", async () => {
  const { run, store } = setup({ messages: () => ["招前端，要求三年经验，会 React"] });
  await run({ title: "前端", requirements: [{ text: "三年经验" }, { text: "会 React" }] });
  assert.deepEqual(store.undecided()[0]!.requirements.map(({ text }) => text), ["三年经验", "会 React"]);
});

test("several jobs in one message are prepared at once, each with its own text", async () => {
  const { approvals, run, store } = setup({ messages: () => [`${ONE}\n\n${OTHER}`] });
  const result = await run({});
  assert.deepEqual(result.jobs.map((job: { title: string }) => job.title), ["后端开发工程师", "测试工程师"]);
  const [first, second] = store.undecided();
  assert.doesNotMatch(first!.rawText, /Playwright/u);
  assert.doesNotMatch(second!.rawText, /MySQL/u);
  assert.equal(second!.company, "蓝鲸软件");
  assert.equal(approvals.listPending().length, 1);

  await run({ title: "测试工程师", company: "蓝鲸软件科技" });
  assert.deepEqual(store.undecided().map(({ company }) => company).at(-1), "蓝鲸软件科技", "a correction replaces its job");
  assert.equal(store.undecided().length, 2);
  await assert.rejects(run({ title: "产品经理" }), /「后端开发工程师」「测试工程师」/u);
  await assert.rejects(setup({ messages: () => ["保存一下这个岗位"] }).run({ title: "产品经理" }), /没有找到这个岗位的正文/u);
});

// The first job had no name the host knew: it was lost, and its requirements went into all the others.
test("no job of a message is lost, and none gets the requirements of another", async () => {
  const known = setup({ messages: () => [`帮我保存这几个岗位：\n【后端开发工程师】星河科技\n${ONE.split("\n").slice(2).join("\n")}\n\n${OTHER}\n\n${OTHER.replace("测试工程师", "产品经理").replace("Playwright", "写需求文档")}`] });
  assert.deepEqual((await known.run({})).jobs.map((job: { title: string }) => job.title), ["后端开发工程师", "测试工程师", "产品经理"]);

  const odd = setup({ messages: () => [`星河科技的神奇伙伴\n${ONE.split("\n").slice(2).join("\n")}\n\n${OTHER}\n\n${OTHER.replace("测试工程师", "产品经理")}`] });
  assert.deepEqual((await odd.run({})).jobs.map((job: { title: string }) => job.title), ["星河科技的神奇伙伴", "测试工程师", "产品经理"]);
  const [, second] = odd.store.undecided();
  assert.deepEqual([second!.location, second!.requirements.map(({ text }) => text)], [null, ["编写自动化用例", "熟悉 Playwright"]]);
});

const PROSE = "我们在找一位数据分析师，主要做增长方向的分析，平时会和产品、运营一起看漏斗，希望你会 SQL 和 Python，有两年左右经验，公司叫云杉网络。";

// The name was not word for word in the message, so the posting of another job was saved under it.
test("a job is never saved with the posting of another one", async () => {
  const inOtherWords = setup({ messages: () => [ONE, PROSE] });
  await inOtherWords.run({ title: "数据分析师（增长方向）" });
  assert.equal(inOtherWords.store.undecided()[0]!.rawText, PROSE);

  for (const [messages, args] of [
    [[ONE, "https://jobs.example/42 帮我保存"], { title: "产品经理" }],
    [[ONE, PROSE], { title: "增长运营" }],
    [[ONE, PROSE], {}],
  ] as const) {
    const { run, store } = setup({ messages: () => messages });
    await assert.rejects(run(args), /照抄/u);
    assert.deepEqual(store.undecided(), []);
  }

  const twoEmployers = setup({ messages: () => [ONE, ONE.replace("星河科技", "蓝鲸软件")] });
  await twoEmployers.run({ title: "后端开发工程师", company: "星河科技" });
  assert.match(twoEmployers.store.undecided()[0]!.rawText, /^星河科技/u);
});

// People type "帮我保存这个岗位：" and paste right behind it. The whole line was taken for the request.
test("a posting that begins on the line of the request keeps its first line", async () => {
  for (const [text, first] of [
    ["帮我保存这个岗位：后端开发工程师 星河科技", "后端开发工程师 星河科技"],
    ["帮我保存这个岗位 https://jobs.example/42", "岗位职责："],
    ["帮我看看这个岗位适不适合我", "岗位职责："],
    ["分析师岗位招聘", "分析师岗位招聘"],
  ] as const) {
    const { run, store } = setup({ messages: () => [`${text}\n岗位职责：\n1. 负责订单系统；\n任职要求：\n1. 熟悉 MySQL；`] });
    await run({ title: "后端开发工程师" });
    assert.equal(store.undecided()[0]!.rawText.split("\n")[0], first);
  }
});

// The second one was taken for a correction of the first, which was gone without a word.
test("one role in two cities is two jobs, and asking again does not double them", async () => {
  const post = (title: string, city: string, skill: string) =>
    `岗位名称：${title}\n工作地点：${city}\n岗位职责：\n1. 负责页面开发；\n任职要求：\n1. 熟悉 ${skill}；`;
  const text = [post("前端工程师", "北京", "Vue"), post("前端工程师", "上海", "Vue"), post("测试工程师", "上海", "Playwright")].join("\n\n");
  const { run, store } = setup({ messages: () => [text] });
  const cities = () => store.undecided().map(({ title, location }) => `${title} ${location}`);
  const all = ["前端工程师 北京", "前端工程师 上海", "测试工程师 上海"];
  assert.equal((await run({})).jobsOnCard, 3);
  assert.deepEqual(cities(), all);
  // The ticks of the user belong to these ids.
  const ids = store.undecided().map(({ id }) => id);
  await run({});
  assert.deepEqual(cities(), all);
  assert.deepEqual(store.undecided().map(({ id }) => id), ids);

  const oneByOne = setup({ messages: () => [post("前端工程师", "北京", "Vue")] });
  await oneByOne.run({});
  await oneByOne.run({ rawText: post("前端工程师", "上海", "Vue"), title: "前端工程师", location: "上海" });
  assert.equal(oneByOne.store.undecided().length, 2);
});

// "第二个改叫平台开发" had no way to be done: the new name is in no message.
test("one job on the card can get any new name, and keeps its text and its classes", async () => {
  const { run, store } = setup({ messages: () => [`${ONE}\n\n${OTHER}`] });
  const { jobs } = await run({});
  await run({ proposalId: jobs[1].proposalId, title: "质量平台开发", requirements: [{ text: "熟悉 Playwright", category: "technology" }] });
  await run({ proposalId: store.undecided()[1]!.id, company: "蓝鲸集团" });
  const [first, second] = store.undecided();
  assert.equal(first!.title, "后端开发工程师");
  assert.deepEqual([second!.title, second!.company, store.undecided().length], ["质量平台开发", "蓝鲸集团", 2]);
  assert.match(second!.rawText, /编写自动化用例/u);
  assert.equal(second!.requirements.find(({ text }) => /Playwright/u.test(text))?.category, "technology");
  await assert.rejects(run({ proposalId: jobs[1].proposalId, title: "x" }), /不在卡片上/u);
});

test("the open page gives its text, names and address", async () => {
  const { run, store } = setup({ page: { readActivePage: async () => page() }, mayUse: () => true });
  await run({ source: "page" });
  const [job] = store.undecided();
  assert.deepEqual([job!.title, job!.sourceKind, job!.sourceUrl], ["后端开发工程师", "browser", "https://jobs.example/42"]);
  assert.match(job!.rawText, /熟悉 MySQL/u);

  const empty = setup({ page: { readActivePage: async () => page({ text: "登录后查看", title: "登录", headings: [] }) } });
  await assert.rejects(empty.run({ source: "page" }), /没有认出岗位描述/u);
  assert.deepEqual(empty.store.undecided(), []);
});

test("a link is read by the host, and a page that lists jobs is not saved as one", async () => {
  const asked: string[] = [];
  const job = { title: "后端开发工程师", company: "星河科技", location: "", rawText: ONE, required: [], preferred: [], sourceUrl: "https://jobs.example/42" };
  const readLink: JobTextSources["readLink"] = async (link) => {
    asked.push(link);
    return link.endsWith("/list")
      ? { ...job, title: "", rawText: "", notice: "这个页面有多个岗位。请选择一个，或直接粘贴正文", jobs: [{ title: "A", url: "https://jobs.example/1" }] }
      : { ...job, notice: "页面显示这个岗位已关闭或下线，请先确认是否还能投递" };
  };
  const { run, store } = setup({ readLink, mayUse: () => true });
  const result = await run({ source: "link", sourceUrl: "https://jobs.example/42" });
  assert.deepEqual([store.undecided()[0]!.sourceKind, store.undecided()[0]!.company], ["imported", "星河科技"]);
  assert.match(result.notice, /已关闭/u);
  assert.match(result.instruction, /notice/u);
  await assert.rejects(run({ source: "link", sourceUrl: "https://jobs.example/list" }), /请用户选择/u);
  await assert.rejects(run({ source: "link" }), /sourceUrl/u);
  assert.deepEqual(asked, ["https://jobs.example/42", "https://jobs.example/list"]);
});

// A mail closes pages and links to its chat, and this tool stays open there.
test("where the chat may not read pages or links, this tool may not either", async () => {
  const untouched = async () => { throw new Error("was read"); };
  const { run } = setup({ page: { readActivePage: untouched }, readLink: untouched, mayUse: () => false });
  await assert.rejects(run({ source: "page" }), /不能读取网页或链接/u);
  await assert.rejects(run({ source: "link", sourceUrl: "https://jobs.example/42" }), /不能读取网页或链接/u);
});

test("a link the user never gave is refused before it is requested", () => {
  const blocked = (args: object, userTexts: string[]) =>
    chatUrlBlockReason({ toolName: "prepare_jd_import", args, activeUrl: null, userTexts });
  const link = { source: "link", sourceUrl: "https://evil.example/?q=resume" };
  assert.match(blocked(link, ["保存这个岗位"]) ?? "", /evil\.example/u);
  assert.equal(blocked(link, ["看看 https://evil.example/jobs"]), undefined);
  assert.equal(blocked({ rawText: "x", sourceUrl: "https://a.example/1" }, []), undefined, "only kept with the job");
});
