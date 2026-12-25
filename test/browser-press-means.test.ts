import assert from "node:assert/strict";
import test from "node:test";

import type { PressEvidence } from "../src/desktop/main/browser/browser-click-target.js";
import { safeClick } from "../src/desktop/main/browser/browser-safe-clicks.js";
import { all, clickHint, FORM, pressed, type More } from "./support/click-hint.js";

// A harmless word does not make a press harmless when the page writes beside it what the press does.

const plain = (beside: string): More => ({ beside, around: { typed: 0 } });
const shape = (part: PressEvidence["part"], beside: string, more: Partial<PressEvidence> = {}): More =>
  ({ tagName: "LI", type: null, typeAttribute: null, beside, evidence: { part, ...more } });
const card = (beside: string): More => shape("card", beside, { asked: "后端开发工程师 北京 · 3-5年" });

test("every kind of button is the user's where the page says that it sends, tells others or binds", () => {
  for (const [text, more] of [
    ["保存", plain("保存后，你的主页和联系方式将对所有企业公开")], ["Save", plain("Saving will publish your profile to all employers.")], ["保存", plain("修改将实时同步给已投递的企业")],
    ["Save changes", plain("Your changes will be visible to recruiters immediately.")], ["Save", plain("When you save, recruiters will see your new resume")],
    ["Save", plain("Once saved, hiring teams can see what you are looking for.")], ["Save", plain("After saving, employers may contact you directly.")], ["保存", plain("保存后不可修改")], ["Save", plain("Once saved, your answers cannot be changed.")],
    ["下一个", plain("点“下一个”代表对当前职位感兴趣，对方将收到你的简历")], ["展开全部", plain("展开后将消耗 1 次沟通权益并通知对方")], ["查看详情", plain("查看后将告知招聘者你对该职位感兴趣")],
    ["添加工作经历", plain("新增的工作经历会通知所在公司 HR 核实")], ["编辑", { ...plain("点击编辑将撤回已投递的简历"), around: FORM }], ["上传简历", plain("上传即视为投递")],
    ["确定", { ...plain("确定后将向该城市的企业推荐你的简历"), evidence: { title: "选择城市", picks: true } }],
  ] as Array<[string, More]>) {
    assert.equal(pressed(text, more), null, more.beside);
    assert.notEqual(pressed(text, { ...more, beside: "" }), null, `${text} alone is known`);
  }
});

test("a card, a filter, a tab and a page number are held to the words around them as well", () => {
  for (const [text, more] of [
    ["后端开发工程师", card("选择要投递的岗位，点击即投递")], ["后端开发工程师", card("以下职位支持极速投递，点开卡片即完成投递")], ["后端开发工程师", card("Tap a role to apply instantly")],
    ["北京", shape("filter", "选择后将按此条件自动投递")], ["公司介绍", shape("tab", "点击“公司介绍”后将把你的简历发给本公司员工")], ["2", shape("page", "翻到下一页将自动向本页职位的招聘者打招呼")],
    ["竞业限制说明", shape("fold", "展开阅读即视为您已知悉并同意上述条款")], ["15-20K", shape("answer", "期望薪资（选择后发送给对方）", { asked: "期望薪资", mates: ["15-20K", "20-30K"] })],
  ] as Array<[string, More]>) {
    assert.equal(pressed(text, more), null, more.beside);
    assert.notEqual(pressed(text, { ...more, beside: "" }), null, `${text} alone is known`);
  }
});

test("a way out is one unless the page says what it gives up", () => {
  for (const [text, beside] of [["关闭", "关闭后默认接受该时间"], ["返回", "返回即放弃本次 Offer"], ["返回上一页", "离开本页即代表放弃该面试时段"], ["关闭", "退出后视为拒绝本次邀约"], ["返回", "离开后未保存的内容会丢失"], ["取消", "取消后名额将释放给其他候选人"]] as const) {
    assert.equal(pressed(text, { beside, evidence: { closes: true } }), null, beside);
  }
  for (const [text, beside] of [["关闭", "关闭后可在“我的投递”中查看"], ["取消", "取消后可重新投递"], ["返回", "返回后已填写的内容不会丢失，提交前可随时修改"], ["返回", "点击“投递”即表示同意隐私政策"], ["关闭", "取消预约后名额将释放"], ["返回", "返回后已填内容不会丢失"]] as const) {
    assert.equal(pressed(text, { beside, evidence: { closes: true } }), "undo", beside);
  }
});

test("what the page says of another button, of later or of what does not happen holds nothing back", () => {
  for (const [text, more] of [
    ["保存", plain("保存后可继续编辑")], ["保存草稿", plain("提交后将无法修改，请仔细核对")], ["保存", plain("注册/登录即表示同意用户协议")], ["保存", plain("填写完成后点击提交，简历将发送给企业")], ["保存", plain("保存后不会发送给企业")], ["保存", plain("收藏后将通知招聘者")],
    ["Save", plain("Once saved, you can share it later")], ["Save", plain("Once submitted, your answers cannot be changed.")], ["Save draft", plain("You can submit your application later")], ["展开全部", plain("点击提交即表示您同意《隐私政策》")], ["展开", plain("阅读并勾选即视为同意隐私条款")], ["Show more", plain("By clicking Submit, you agree to our privacy policy")],
    ["展开", plain("Click the button below to submit your application")], ["上传简历", plain("上传简历后，系统会自动解析并填写申请表")], ["上传简历", plain("上传后将随申请一起提交")], ["搜索", plain("机会就在眼前，投递心仪岗位")],
    ["后端开发工程师", card("点击职位即可查看详情并投递")], ["后端开发工程师", card("看中职位，点击后即可投递")], ["后端开发工程师", card("Click on a job title to view details and apply online")], ["上海", shape("filter", "选择后系统将自动匹配职位")],
  ] as Array<[string, More]>) assert.notEqual(pressed(text, more), null, `${text}: ${more.beside}`);
});

test("among the questions of a form, a consent beside them is not said of every answer", () => {
  const answer = (more: More) => pressed("本科", { ...shape("choice", "勾选即表示您同意《隐私协议》", { asked: "最高学历", sends: true }), role: "option", around: FORM, ...more });
  assert.equal(answer({}), "answer");
  assert.equal(pressed("继续深造", { ...shape("choice", "", { asked: "毕业后的打算 继续深造 毕业后的打算", sends: true }), role: "option", around: FORM }), "answer", "the question itself");
  assert.equal(answer({ evidence: { part: "choice", asked: "最高学历", sends: true, over: "选择后将自动投递" } }), null, "but what stands over the answers is");
});

test("what a press does by the words of the page has to be known as harmless, not only free of known harm", () => {
  for (const [text, more] of [
    ["保存", plain("名片一经保存，HR 搜索时就能看到")], ["查看", plain("查看后视为已签收")], ["View details", plain("Opening the document counts as acceptance.")], ["确定", { ...plain("确定即开通该地区的职位短信提醒，每条 0.1 元"), evidence: { title: "选择城市", picks: true } }],
    ["后端开发工程师", card("Opening a role sends your profile to the employer.")], ["保存", plain("保存后将生成新的订单")], ["展开全部", plain("展开后计时开始")], ["Save", plain("Once you save, the timer starts.")], ["Save", plain("Saving locks this section.")],
    ["后端开发工程师", card("单击卡片=右滑喜欢")], ["确定", { ...plain("志愿一经确定不得更改"), evidence: { title: "选择城市", picks: true } }], ["Save", plain("Changes go live for employers the moment you save.")],
    ["展开全部", plain("对方能看到您展开过这一段")], ["添加工作经历", plain("新增内容实时对已沟通企业可见")], ["保存", plain("以下信息对所有招聘者可见")],
    ["北京", shape("filter", "选择后立即生效且计入次数")], ["上传简历", plain("上传后将替换企业收到的版本")],
  ] as Array<[string, More]>) assert.equal(pressed(text, more), null, more.beside);
  for (const [text, more] of [
    ["保存", plain("保存后将自动刷新列表")], ["查看", plain("查看后可下载")], ["View details", plain("Opening the document may take a moment. Viewing it shows the full text.")], ["后端开发工程师", card("Clicking a job title opens its details.")], ["Save", plain("Once you save, you can still edit this section.")],
    ["Save", plain("Read about what you will do here")], ["展开全部", plain("负责产品上线后的数据分析，阅读需求文档，会与多个团队协作")], ["保存", plain("请仔细核对，修改后请重新上传成绩单")], ["上传简历", plain("上传后，系统将识别并填入教育经历")], ["搜索", plain("搜索结果会按时间排序")], ["北京", shape("filter", "选择后将显示该城市的职位")], ["北京", shape("filter", "选择后列表会自动更新")],
    ["保存草稿", plain("草稿保存后 30 天内有效")], ["上一步", { ...plain("返回上一步不会丢失已填写的内容"), around: FORM }], ["保存", { ...plain("您的信息将提供给招聘团队"), around: FORM }], ["保存", plain("未经您同意不会向企业展示联系方式")],
    ["保存", plain("投递后，HR 会在 7 天内查看您的简历")], ["展开全部", plain("完成用户调研后将结论同步给公司")],
  ] as Array<[string, More]>) assert.notEqual(pressed(text, more), null, `${text}: ${more.beside}`);
});

test("the user is told which words of the page held it back", () => {
  const safe = safeClick(clickHint("保存", plain("保存后，你的主页将对所有企业公开")));
  assert.match(safe.kind === null ? safe.why : "", /保存后[，,]你的主页将对所有企业公开/u);
});

test("a row to choose from is judged by the line over it", () => {
  for (const over of all("把简历发给哪位招聘者？|求职状态（招聘方可见）|当前状态（对 HR 可见）|选择要联系的 HR|请选择面试时间（选定后立即生效）|选一个时间，选中即预约成功|你有两个意向岗位，请确认最终接受哪一个|Who should receive your resume?")) {
    for (const part of ["tab", "filter", "card"] as const) assert.equal(pressed("后端开发工程师", shape(part, "", { over, asked: "后端开发工程师 北京" })), null, `${part}: ${over}`);
    assert.equal(pressed("张女士", shape("answer", "", { asked: over, mates: ["张女士", "刘先生"] })), null, over);
  }
  for (const over of all("推荐职位|工作经验|感兴趣的职位|Jobs you may be interested in|选择意向职位，查看详情|选择要投递的岗位|已投递的职位|Open roles")) {
    for (const part of ["tab", "filter", "card"] as const) assert.equal(pressed("后端开发工程师", shape(part, "", { over, asked: "后端开发工程师 北京" })), "look", `${part}: ${over}`);
  }
});

test("saving a setting of who sees the user is theirs, saving a part of the form or a draft is not", () => {
  const save = (text: string, more: Partial<PressEvidence>) => pressed(text, { evidence: more });
  for (const near of all("向招聘方公开我的简历和手机号\n隐私设置|所有招聘者 仅投递过的公司\n谁可以看到我|Privacy settings")) assert.equal(save("保存", { near }), null, near);
  assert.equal(save("Save", { over: "Who can see your profile" }), null);
  for (const near of all("教育经历|我已阅读并同意隐私政策 提交申请|公开发表的论文\n科研经历|Work experience")) assert.equal(save("保存", { near }), "undo", near);
  assert.equal(save("保存草稿", { near: "向招聘方公开我的简历" }), "undo");
});
