import assert from "node:assert/strict";
import test from "node:test";

import type { PressEvidence } from "../src/desktop/main/browser/browser-click-target.js";
import { all, clickHint, FORM, pressed, type More } from "./support/click-hint.js";
import { evaluateClickTarget } from "../src/desktop/main/browser/browser-click-guards.js";
import { safeClick } from "../src/desktop/main/browser/browser-safe-clicks.js";

// Where only the shape of an element is known, its words must not speak of what is the user's alone.

const shape = (part: PressEvidence["part"], more: Partial<PressEvidence> = {}): More => ({ tagName: "DIV", type: null, typeAttribute: null, evidence: { part, ...more } });

test("a tab, a filter or a heading that speaks of sending, contact, visibility or a decision is the user's", () => {
  for (const text of all("简历直达|找人内推|帮我投|批量打招呼|一键沟通全部|换电话|加入人才库|离职-随时到岗|在职-看看机会|在线|隐身|简历开放给猎头|解锁招聘者联系方式|感兴趣|公开简历|Refer me|Get referred|Message all|Open to work|Unlock contacts")) {
    for (const part of ["tab", "filter", "fold"] as const) assert.equal(pressed(text, shape(part)), null, `${part}: ${text}`);
  }
});

test("other names of parts, lists and questions are looked at", () => {
  for (const text of all("岗位亮点|联系方式|公开课|开放职位|收到的邀请|关注的公司|团队故事|申请须知|投递过程中如何修改资料？|5-10年|近三天|D轮及以上|Perks|Contact information|Similar jobs|How do I contact you?")) {
    const target = clickHint(text, shape("fold"));
    // The other gate may still refuse a word that sends.
    if (evaluateClickTarget(target).allow) assert.equal(safeClick(target).kind, "look", text);
  }
});

test("one of a list in a window is chosen when the window asks for a fact", () => {
  const pick = (text: string, asked: string, more: More = {}) => pressed(text, { tagName: "LI", type: null, typeAttribute: null, ...more, evidence: { part: "pick", asked, title: asked, mates: [text, "其他"] } });
  for (const [text, title] of [["成都", "选择城市"], ["后端开发", "选择职位类别"], ["浙江大学", "选择学校"], ["本科", "请选择学历"], ["游戏", "请选择期望行业"], ["20-30K", "期望薪资"], ["Berlin", "Select location"], ["Example University", "Select your university"]] as const) assert.equal(pick(text, title), "answer", title);
  for (const [text, title] of [
    ["李女士", "选择要联系的 HR"], ["中文简历", "选择要投递的简历"], ["中文简历", "更换默认简历"], ["您好", "选择打招呼语"], ["技术部", "选择收件人"], ["周三 10:00", "选择面试时间"], ["离职", "选择求职状态"], ["Acme", "Share your profile with"],
    ["第二项", "操作"], ["立即投递", "选择城市"],
  ] as const) assert.equal(pick(text, title), null, `${title}: ${text}`);
  assert.equal(pick("周三", "选择时间", { question: "选择时间 与面试官通话 周三 周四" }), null, "an hour to talk");
});

test("yes to a question about the user is an answer, yes to going ahead is not", () => {
  const says = (text: string, part: PressEvidence["part"], asked: string, more: More = { around: FORM }) => pressed(text, { tagName: "DIV", type: null, typeAttribute: null, ...more, evidence: { part, asked, mates: ["Yes", "No"], sends: true } });
  for (const asked of all("Are you authorized to work?|Do you require visa sponsorship?|Are you willing to relocate?|Have you worked for Acme?")) {
    for (const part of ["entry", "answer"] as const) for (const text of ["Yes", "No"]) assert.equal(says(text, part, asked), "answer", `${part}: ${asked} ${text}`);
  }
  for (const asked of all("Submit your application?|Are you sure you want to leave?|Are you ready to apply?|Will you attend?|Do you want to continue?|Do you accept the offer?|Would you like to share your profile?|Can we contact you?|Save")) {
    for (const part of ["entry", "answer"] as const) assert.equal(says("Yes", part, asked), null, `${part}: ${asked}`);
  }
  assert.equal(says("Yes", "answer", "Do you have a driving licence?", {}), null, "outside a form it may work at once");
  assert.equal(says("Yes, submit", "entry", "Are you willing to relocate?"), null);
});

test("a day that is a visit or cannot be taken back is the user's", () => {
  const day = (more: Partial<PressEvidence>) => pressed("18", shape("day", more));
  for (const over of all("选择到访日期|请选择参观时间|Choose a day for your visit|选择日期，点选后不可修改|请选择签约日期")) assert.equal(day({ over }), null, over);
  for (const over of all("最早到岗日期|毕业时间|Start date")) assert.equal(pressed("18", { ...shape("day", { over }), around: { typed: 1 } }), "answer", over);
  assert.equal(pressed("18", { ...shape("day", { over: "请选择答复的日期", alone: "day" }), around: { typed: 0 } }), null, "no field is there that could ask for it");
  assert.equal(pressed("18", { ...shape("day"), around: { typed: 0 } }), "answer", "a calendar that has opened belongs to a field");
});

test("a tour of the page may be skipped, a step of a form not without knowing what follows", () => {
  assert.equal(pressed("跳过", { evidence: { title: "新手引导 1/3" } }), "look");
  assert.equal(pressed("Skip", { evidence: { title: "Product tour" } }), "look");
  for (const title of all("上传简历|完善资料|投递引导|Application guide")) assert.equal(pressed("跳过", { evidence: { title } }), null, title);
});

test("the usual ways to say show, keep and take are known by their form", () => {
  for (const text of all("点击加载更多|查看该公司全部 36 个在招职位|查看本部门的全部职位|点击查看全部|点击展开更多职位|查看《隐私政策》|查看「岗位要求」|查看进度详情|查看面试安排|Click to view details|收藏的职位|Life at Acme")) assert.equal(pressed(text), "look", text);
  for (const text of all("保存本模块|保存此部分|保存本节")) assert.equal(pressed(text), "undo", text);
  // Some sites show the employer who has kept a job.
  for (const text of all("收藏|收藏职位|加入收藏|Bookmark")) assert.equal(pressed(text), null, text);
  for (const text of all("点击投递|点此沟通|收藏并投递|收藏并告诉 HR|保存并公开|Click to apply|Click here to connect")) assert.equal(pressed(text), null, text);
  for (const title of all("筛选|更多筛选|Filters")) assert.equal(pressed("确定", { evidence: { title } }), "look", title);
  for (const title of all("筛选并投递|Filter & auto-apply|筛选简历")) assert.equal(pressed("确定", { evidence: { title } }), null, title);
  assert.equal(pressed("我的投递", { role: "tab" }), "look");
  assert.equal(pressed("面试邀请", { role: "tab" }), "look");
  assert.equal(pressed("面试邀请"), null, "as a button it may answer one");
});

test("a part of the form counted in front of its name shows the steps, files and lists do not", () => {
  const next = (...steps: string[]) => pressed("保存并下一步", { steps, around: FORM });
  for (const line of all("1/4 个人信息|2/5 教育经历|1 / 3 基本信息|1/4 Work experience")) assert.equal(next(line), "go-on", line);
  for (const line of all("4/4 附加信息|1/4 附件|1/3 简历附件|1/4 Documents|0/3 教育经历|2/9 北京|12/12")) assert.equal(next(line), null, line);
  assert.equal(next("1/4 教育经历", "2/3 项目经历"), null, "what is filled in each part");
});
