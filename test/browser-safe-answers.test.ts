import assert from "node:assert/strict";
import test from "node:test";

import type { ClickTargetHint, PressEvidence, QuestionsAround } from "../src/desktop/main/browser/browser-click-target.js";
import { evaluateClickTarget } from "../src/desktop/main/browser/browser-click-guards.js";
import { decidesNow, safeClick, type SafeKind } from "../src/desktop/main/browser/browser-safe-clicks.js";

// What an element is drawn as does not make it harmless: an "option" can send, a "switch" can publish.
// And an ordinary button is pressed when the page shows what it is, not only when its one word is known.

type More = Partial<Omit<ClickTargetHint, "evidence" | "around">> & { evidence?: Partial<PressEvidence>; around?: Partial<QuestionsAround> };
const hint = (text: string, { evidence, around, ...more }: More = {}): ClickTargetHint => ({
  tagName: "BUTTON", type: "button", typeAttribute: "button", role: null, ariaLabel: "", text, value: "", name: "", id: "", testId: "",
  title: "", href: "", className: "", download: false, inForm: false, ...more,
  evidence: { part: "", asked: "", mates: [], picks: false, title: "", typed: 0, closes: false, filters: false, alone: "", chat: false, sends: false, near: "", rows: false, over: "", ...evidence },
  ...(around ? { around: { typed: 0, chosen: 0, gone: false, turns: "", ...around } } : {}),
});
/** Both gates, as before every press. */
const pressed = (text: string, more?: More): SafeKind | null => {
  const target = hint(text, more);
  return evaluateClickTarget(target, "https://hr.example").allow ? safeClick(target).kind : null;
};
const all = (list: string): string[] => list.split("|");
const option = (asked: string, more: Partial<PressEvidence> = {}): More => ({ tagName: "LI", type: null, typeAttribute: null, role: "option", evidence: { part: "choice", asked, ...more } });
const tick = (alone: "tick" | "switch", more: Partial<PressEvidence> = {}): More => ({ tagName: "DIV", type: null, typeAttribute: null, role: alone === "switch" ? "switch" : "checkbox", evidence: { part: "choice", alone, ...more } });
const FORM = { typed: 3, chosen: 1 };

test("an option that does something is no answer, also when only a part of it says so", () => {
  for (const [text, asked] of [
    ["前端工程师 · 一键投递", "搜索职位"], ["接受 Offer", "处理方式"], ["接受录用并立即入职", "处理方式"], ["Java 开发，立即沟通", "推荐职位"], ["Product Designer | Apply now", "Search jobs"],
    ["预约面试", "下一步安排"], ["Accept offer", "Decision"], ["撤回申请", "更多"], ["授权并登录", ""], ["一键导入", ""], ["同步到其他平台", "操作"], ["Withdraw application", "Actions"],
  ] as Array<[string, string]>) assert.equal(pressed(text, option(asked)), null, text);
});

test("with nothing else that sends it, an option must not reach anybody or replace anything", () => {
  const alone = all("后端开发（点击即投）|从领英导入|导入在线简历|认识 Boss|联系招聘者|通知我的朋友|Connect with the team|Import from LinkedIn");
  for (const text of alone) assert.equal(pressed(text, option("推荐")), null, text);
  for (const text of all("导入数据|联系客户|沟通协调")) assert.equal(pressed(text, { ...option("主要工作内容", { sends: true }), around: FORM }), "answer", `${text} in a form`);
  for (const text of all("确认参加 3 月 5 日面试|从领英导入并覆盖|帮我海投相似职位|一键投递|接受录用")) assert.equal(pressed(text, { ...option("面试安排", { sends: true }), around: FORM }), null, `${text} in a form`);
  for (const [text, asked] of [["招聘网站投递", "应聘渠道"], ["电话联系", "希望的联系方式"], ["校友联系我", "您从哪里得知我们"], ["Recruiter contacted me", "How did you hear about us?"], ["投递过", "以前的情况"], ["沟通能力", "你的优势"]] as Array<[string, string]>) {
    assert.equal(pressed(text, option(asked)), "answer", text);
  }
});

test("OK in a window needs to know what is picked there", () => {
  for (const title of all("选择城市|选择毕业院校|选择期望工作城市|请选择行业|Select your current location|编辑教育经历")) assert.equal(pressed("确定", { evidence: { picks: true, title } }), "undo", title);
  for (const title of all("选择面试时间|选择要接受的录用|选择招呼语|选择名额|Choose an interview slot|幸运大转盘")) assert.equal(pressed("确定", { evidence: { picks: true, title } }), null, title);
  assert.equal(pressed("确定", { evidence: { picks: true } }), "undo", "a calendar has no title");
});

test("an hour of an interview is booked by picking it, unless something else confirms it", () => {
  for (const asked of all("选择面试时间|请选择面试时段|Choose an interview slot")) {
    assert.equal(pressed("周三 10:00", option(asked)), null, asked);
    assert.equal(pressed("周三 10:00", { ...option(asked, { sends: true }), around: FORM }), "answer", asked);
  }
});

test("a question about who may see something, or that gives it to others, is the user's", () => {
  for (const asked of all("是否把简历留给其他部门|向企业展示我的手机号|当前求职状态（企业可见）|对招聘者公开联系方式|Share that you're #OpenToWork|Who can see your profile")) {
    assert.equal(pressed("是", { ...option(asked, { sends: true }), around: FORM }), null, asked);
  }
  for (const asked of all("向哪位主管汇报|是否有海外留学经历|Are you open to work remotely?")) assert.equal(pressed("是", { ...option(asked, { sends: true }), around: FORM }), "answer", asked);
  for (const text of all("所有人|仅招聘者可见|Recruiters only|All LinkedIn members")) assert.equal(pressed(text, { ...option("范围", { sends: true }), around: FORM }), null, text);
});

test("throwing the form away or taking an older one is no answer, also inside a form", () => {
  for (const text of all("清空重填|重新填写|使用上次的申请|沿用之前的简历|Use my last application|Discard draft")) assert.equal(pressed(text, { ...option("填写方式", { sends: true }), around: FORM }), null, text);
  for (const text of all("手动填写|使用过两年|使用相同地址")) assert.equal(pressed(text, { ...option("填写方式", { sends: true }), around: FORM }), "answer", text);
});

test("words that ask or greet somebody are a message, unless a form asks for them", () => {
  for (const text of all("请问还招人吗|您好，想了解一下|我对该岗位感兴趣|Hello, is this still open?")) assert.equal(pressed(text, option("话题")), null, text);
  for (const asked of all("猜你想说|快捷回复|常用语|Suggested replies")) assert.equal(pressed("薪资范围", option(asked)), null, asked);
  assert.equal(pressed("对公司文化感兴趣", { ...option("选择我们的原因", { sends: true }), around: FORM }), "answer");
});

test("a tick that tells others is the user's in a form as well", () => {
  const tick = (text: string) => pressed(text, { ...option("", { alone: "tick", sends: true }), around: FORM });
  for (const text of all("职位有更新时替我重新投递|到期后帮我续期|同时将我的简历加入猎头库|把我的联系方式提供给合作方|加入候选人名单|通知我的内推人|同时发送给猎头|Notify my referrer")) assert.equal(tick(text), null, text);
  for (const text of all("有客户沟通经验|暂无工作经历|发过论文|通讯地址相同")) assert.equal(tick(text), "answer", text);
});

test("outside a form only a question that applications ask is answered", () => {
  for (const asked of all("更多|默认简历|选择简历版本|您的决定|王女士邀请您聊一聊|在线状态|偏好")) {
    assert.equal(pressed("第二项", option(asked)), null, asked);
    assert.equal(pressed("第二项", option(asked, { filters: true })), "answer", `${asked} as a filter`);
  }
  for (const asked of all("期望办公方式|学院|设计方向|现状|现居住地|每周可实习天数|列表 地图模式|相关工作年限|是否接受调剂|您从哪里得知我们|Which office do you prefer?")) assert.equal(pressed("第二项", option(asked)), "answer", asked);
  assert.equal(pressed("第二项", { ...option("偏好", { sends: true }), around: FORM }), "answer", "another button sends the form");
  const radio = { ...option("上海 北京"), tagName: "INPUT", type: "radio", role: null };
  assert.deepEqual([pressed("", { ...radio, inForm: true }), pressed("", radio)], ["answer", null], "the browser sends it with its form");
  assert.equal(pressed("后端开发", option("搜索职位")), "answer", "what a search offers");
});

test("something at once is no answer, starting a job at once is", () => {
  assert.equal(pressed("立即视频面试", { ...option("申请方式", { sends: true }), around: FORM }), null);
  for (const text of all("立即到岗|马上入职|立即可到岗")) assert.equal(pressed(text, { ...option("到岗时间", { sends: true }), around: FORM }), "answer", text);
});

test("statements and mail are the user's to tick, facts are not", () => {
  const tick = (text: string) => pressed(text, { ...option("", { alone: "tick", sends: true }), around: FORM });
  for (const text of all("我已知悉并愿意接受背景核查|以上信息均真实有效|Send me weekly job alerts|每周推送合适岗位")) assert.ok(tick(text) === null || decidesNow(text), text);
  for (const text of all("已取得毕业证书|愿意接受出差|I have a driving licence")) assert.equal(tick(text), "answer", text);
});

test("a day of an appointment, a cross in every row and a telling class are the user's", () => {
  const day = (near: string) => pressed("9", { evidence: { part: "day", near } });
  assert.equal(day("预约电话沟通"), null);
  assert.equal(day("毕业时间"), "answer");
  assert.equal(pressed("关闭", { evidence: { rows: true } }), null);
  assert.equal(pressed("关闭", { evidence: { rows: true, closes: true } }), "undo");
  assert.equal(pressed("关闭"), "undo");
  assert.equal(pressed("查看详情", { className: "btn greet-btn" }), null);
  for (const className of all("btn btn-primary|btn-message-box|detail-link")) assert.equal(pressed("查看详情", { className }), "look", className);
  // Whether more steps follow is asked by the other gate.
  assert.equal(safeClick(hint("继续填写", { question: "尚未保存，确定离开？" })).kind, "undo");
  assert.equal(safeClick(hint("继续填写")).kind, null);
});

test("in a chat a file is sent, elsewhere the button opens the window of the computer", () => {
  for (const text of all("上传简历|选择文件|Attach file")) {
    assert.equal(pressed(text, { evidence: { chat: true } }), null, text);
    assert.equal(pressed(text), "file", text);
  }
});

test("a way out is none where the window asks whether to do exactly that", () => {
  const inWindow = (text: string, question: string) => pressed(text, { question, evidence: { closes: true, title: question } });
  for (const [text, question] of [["关闭", "确认关闭申请？"], ["返回", "确定返回并放弃填写吗？"], ["Close", "Close application?"]] as Array<[string, string]>) assert.equal(inWindow(text, question), null, question);
  for (const [text, question] of [["关闭", "职位详情"], ["取消", "确定删除这段经历吗？"], ["Close", "Job details"]] as Array<[string, string]>) assert.equal(inWindow(text, question), "undo", question);
});

test("opinions, permissions to call somebody and hours of a talk are the user's", () => {
  for (const asked of all("这个职位适合您吗|您对本次面试满意吗|面试时间|可预约面试时段")) assert.equal(pressed("第一项", option(asked)), null, asked);
  for (const asked of all("May we contact your current employer?|是否可以联系您的现任雇主|未通过时推荐至其他岗位")) assert.equal(pressed("Yes", { ...option(asked, { sends: true }), around: FORM }), null, asked);
  assert.equal(pressed("周三上午", { ...option("可面试时间", { sends: true }), around: FORM }), "answer", "the form asks when the user could come");
  assert.equal(pressed("全部已读", { evidence: { part: "tab" } }), null);
});

test("the stage of an application is not changed outside a form", () => {
  for (const asked of all("进展|投递状态|Status")) {
    assert.equal(pressed("进行中", option(asked)), null, asked);
    assert.equal(pressed("进行中", option(asked, { filters: true })), "answer", `${asked} as a filter`);
    assert.equal(pressed("进行中", { ...option(asked, { sends: true }), around: FORM }), "answer", `${asked} in a form`);
  }
});

test("what is saved under a title that others read is the user's", () => {
  const save = (title: string) => pressed("保存", { evidence: { title, typed: 1 } });
  for (const title of all("公开个人主页|写给 HR 的留言|Public profile")) assert.equal(save(title), null, title);
  assert.equal(save("编辑教育经历"), "undo");
});

test("answers that begin like a command stay answers", () => {
  for (const [text, asked] of [
    ["接受", "是否接受调剂"], ["接受调剂", "调剂意愿"], ["立即到岗", "到岗时间"], ["马上入职", "可入职时间"], ["参加过", "是否参加过实习"], ["验证工程师", "期望职位"], ["交换生", "经历类型"], ["支付宝", "从哪里了解到我们"],
    ["合并报表", "擅长领域"], ["公开发表", "论文情况"], ["Go", "Languages"], ["Start immediately", "Availability"], ["放弃", "是否接受调剂"], ["自动化", "专业"], ["招聘网站投递", "应聘渠道"], ["参加", "能否参加线下面试"],
  ] as Array<[string, string]>) assert.equal(pressed(text, option(asked)), "answer", text);
});

test("a switch or a tick that stands for itself is a setting, unless it filters or belongs to a form", () => {
  for (const text of all("自动打招呼|开启求职状态（所有招聘者可见）|智能代投：每天自动帮我投递|消息推送|Open to work|Auto-apply to similar jobs")) assert.equal(pressed(text, tick("switch")), null, text);
  for (const text of all("加入投递清单并立即发出|开启自动打招呼|同步简历到合作平台")) assert.equal(pressed(text, tick("tick")), null, text);
  for (const text of all("只看远程职位|仅显示急招|Remote only|隐藏已投递职位")) for (const kind of ["tick", "switch"] as const) assert.equal(pressed(text, tick(kind)), "answer", text);
  assert.equal(pressed("五险一金", tick("switch", { filters: true })), "answer");
  for (const text of all("至今|目前在职|可以接受出差|使用手机号作为微信号|I currently work here")) assert.equal(pressed(text, { ...tick("tick"), around: FORM }), "answer", text);
  assert.equal(pressed("至今", { ...tick("switch"), around: FORM }), "answer");
  assert.equal(pressed("加入投递清单并立即发出", { ...tick("tick"), around: FORM }), null);
});

test("in a conversation an answer is a message", () => {
  for (const text of all("可以的|暂时不考虑|稍后回复|好的|简历")) for (const part of ["answer", "choice", ""] as const) assert.equal(pressed(text, { tagName: "LI", evidence: { part, asked: "常用语", mates: ["可以的", "不方便"], chat: true } }), null, text);
  assert.equal(pressed("可以", { tagName: "LI", evidence: { part: "answer", asked: "王经理：方便发一份简历吗？", mates: ["可以", "不方便"] } }), null);
  assert.equal(pressed("全部职位", { ...option("职位", { chat: true, filters: true }) }), "answer", "the filter over the list of chats");
  assert.equal(pressed("返回", { evidence: { chat: true } }), "undo");
  assert.equal(pressed("查看详情", { evidence: { chat: true } }), "look");
});

test("choosing what is sent needs another button that sends it", () => {
  for (const asked of all("选择投递的简历|选择要发送的附件|请选择投递简历|Choose a resume to submit")) {
    assert.equal(pressed("中文简历.pdf", option(asked)), null, asked);
    assert.equal(pressed("中文简历.pdf", option(asked, { sends: true })), "answer", asked);
  }
  for (const asked of all("简历语言|是否提交的材料均为本人作品|是否投递过我司，用的哪份简历|Did you submit a resume before?")) assert.equal(pressed("是", option(asked)), "answer", asked);
});

test("a bare add or edit is told by what it stands beside", () => {
  for (const near of all("王经理（HR）|李女士 招聘者|Priya Shah Recruiter|添加好友")) for (const text of ["添加", "Add"]) assert.equal(pressed(text, { evidence: { near }, around: FORM }), null, near);
  assert.equal(pressed("添加", { evidence: { near: "猜你喜欢" } }), null);
  assert.equal(pressed("添加", { evidence: { near: "工作经历" } }), "undo");
  assert.equal(pressed("编辑", { evidence: { near: "字节跳动 产品经理 2020.03 - 2022.06\n工作经历" } }), "undo");
  assert.equal(pressed("编辑", { evidence: { near: "某公司 HR 2020.03 - 2022.06\n工作经历" } }), "undo", "a job the user had");
  assert.equal(pressed("新增", { around: FORM }), "undo");
});

test("the usual words around jobs and forms are looked at by their kind", () => {
  for (const text of all("查看填写示例|查看相似职位|查看公司主页|公司官网|播放视频|暂停|换一批|换一组|查看 TA 发布的其他职位|该公司在招职位|薪资待遇|期望月薪|工作经验|学历要求|公司规模|选择期望职位|请选择城市|中文|简体中文|English|开始填写|" +
    "Explore more opportunities|Browse open roles|Location|Department|Job type|Play video|最新发布|Select a location")) assert.equal(pressed(text), "look", text);
  for (const text of all("暂不下载|暂不安装|继续编辑|继续修改")) assert.equal(pressed(text), "undo", text);
  for (const text of all("选择并投递|播放并打招呼|开始投递|开始填写并提交|发布|发布职位|立即发布|换个微信|开始面试|选择他")) assert.equal(pressed(text), null, text);
});

test("a state names a list only on a tab, and what was sent before is not sending", () => {
  for (const text of all("已投递|面试中|不合适|已查看|Applied|Interviewing|Archived")) {
    assert.equal(pressed(text, { role: "tab" }), "look", text);
    assert.equal(pressed(text), null, `${text} as a button`);
  }
  for (const text of all("投递|立即投递|投递中心|已投递，再次投递|发布简历")) assert.equal(pressed(text, { role: "tab" }), null, text);
});

test("trying again, declining cookies and OK are read together with what stands there", () => {
  assert.equal(pressed("重试", { evidence: { near: "加载失败" } }), "look");
  assert.equal(pressed("Retry", { evidence: { near: "Could not load jobs" } }), "look");
  assert.equal(pressed("重试", { evidence: { near: "投递失败，网络异常" } }), null);
  assert.equal(pressed("重试"), null);
  for (const text of all("Reject all|Only necessary cookies|仅必要|全部拒绝")) {
    assert.equal(pressed(text, { evidence: { near: "We use cookies." } }), "undo", text);
    assert.equal(pressed(text, { evidence: { near: "面试邀请" } }), null, text);
  }
  assert.equal(pressed("Accept all", { evidence: { near: "We use cookies." } }), null, "the user's to allow");
  for (const title of all("选择学历|选择专业|请选择期望城市")) assert.equal(pressed("确认", { evidence: { title } }), "undo", title);
  for (const title of all("选择简历|选择投递的职位|选择沟通对象|就这样")) assert.equal(pressed("确认", { evidence: { title } }), null, title);
});

test("a job that stands alone is opened when its own words name a job", () => {
  const card = (asked: string): More => ({ tagName: "DIV", role: "link", evidence: { part: "card", asked } });
  for (const text of all("算法工程师 深圳|产品经理|Product Designer Remote")) assert.equal(pressed(text, card(text)), "look", text);
  for (const text of all("王经理|和产品经理聊聊|前端工程师.pdf|确认工程师名额")) assert.equal(pressed(text, card(text)), null, text);
});
