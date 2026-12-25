import assert from "node:assert/strict";
import test from "node:test";

import type { ClickTargetHint, PressEvidence, QuestionsAround } from "../src/desktop/main/browser/browser-click-target.js";
import { decidesNow, safeClick, type SafeKind } from "../src/desktop/main/browser/browser-safe-clicks.js";
import { readableText } from "../src/browser/plain-words.js";
import { safeWordsOf, type SafeWords } from "../src/desktop/main/browser/browser-safe-words.js";

// The assistant presses only what it recognises as one of a few harmless kinds. Everything else is the user's.

type More = Partial<Omit<ClickTargetHint, "evidence" | "around">> & { evidence?: Partial<PressEvidence>; around?: Partial<QuestionsAround> };
const hint = (text: string, { evidence, around, ...more }: More = {}): ClickTargetHint => ({
  tagName: "BUTTON", type: "button", typeAttribute: "button", role: null, ariaLabel: "", text, value: "", name: "", id: "", testId: "",
  title: "", href: "", className: "", download: false, inForm: false, ...more,
  evidence: { part: "", asked: "", mates: [], picks: false, title: "", typed: 0, closes: false, filters: false, alone: "", chat: false, sends: false, near: "", rows: false, over: "", ...evidence },
  ...(around ? { around: { typed: 0, chosen: 0, gone: false, turns: "", ...around } } : {}),
});
const kindOf = (text: string, more?: More): SafeKind | null => safeClick(hint(text, more)).kind;
const whyOf = (text: string, more?: More): string => { const safe = safeClick(hint(text, more)); return safe.kind === null ? safe.why : `pressed as ${safe.kind}`; };
const link = (text: string, href: string, more: More = {}): ClickTargetHint => hint(text, { tagName: "A", type: null, typeAttribute: null, href, leaves: true, ...more });
const FORM = { typed: 4, chosen: 1 };

/** As a click reads them: traditional characters and odd spaces are the same words. */
const knownAs = (text: string): SafeWords[] => safeWordsOf(readableText(text));
const WORDS: Array<[SafeWords, string]> = [
  ["look", "展开全部|收起|查看更多|显示更多|查看详情|搜索|筛选|Show more|View details|Search|もっと見る|詳細を見る|더보기|顯示更多|展開更多|檢視詳情|搜尋職缺|Load more jobs"],
  ["reset", "重置|清空|Reset|Clear all"],
  ["leave", "取消|返回|上一步|关闭|返回修改|Cancel|Back|Close|Previous step|戻る|キャンセル|閉じる|취소|닫기|關閉"],
  ["edit", "添加教育经历|新增工作经历|编辑|编辑基本信息|再添加一段|完善简历|Add another|Add work experience|Edit|追加|学歴を追加|추가|新增學歷|編輯"],
  ["save", "保存|存草稿|暂存|保存草稿|Save|Save draft|Save for later|一時保存|임시저장|儲存草稿"],
  ["file", "上传简历|上传附件|选择文件|重新上传|Upload file|Attach|ファイルを選択|파일 선택|上傳履歷|選擇檔案"],
  ["next", "下一步|继续|Next|Continue|次へ|다음"],
  ["skip", "跳过|跳过此步|Skip"],
];

test("the usual words of recruiting sites are known in every language the table covers", () => {
  for (const [kind, list] of WORDS) for (const text of list.split("|")) assert.ok(knownAs(text).includes(kind), `${text}: ${knownAs(text).join()}`);
});

test("words that send, bind, publish or say nothing are not in the table", () => {
  for (const text of ["提交", "投递", "立即投递", "申请职位", "立即沟通", "打招呼", "发送", "交换微信", "提交申请", "就它了", "搞定", "交卷", "送达", "让 HR 看看", "同意", "我已阅读", "授权", "公开简历",
    "刷新简历", "一键导入", "确认投递", "保存并投递", "保存并提交", "上传并投递", "完成并投递", "Submit", "Apply", "Apply now", "Send", "Easy Apply", "Message", "Connect", "Ship it", "Finish application", "I agree", "Save and submit",
    "Continue and submit", "応募する", "送信", "応募を確定する", "지원하기", "제출", "投遞履歷", "送出申請", "儲存並送出"]) {
    assert.deepEqual(knownAs(text), [], text);
  }
});

test("answers are chosen when the question is an ordinary one", () => {
  const asked = "期望工作城市";
  assert.equal(kindOf("上海", { evidence: { part: "choice", asked } }), "answer");
  assert.equal(kindOf("是", { evidence: { part: "answer", asked: "是否接受出差", mates: ["是", "否"] } }), "answer");
  for (const text of ["寄宿制", "清华大学", "自动化", "交互设计", "快消品", "公开课讲师"]) assert.equal(kindOf(text, { tagName: "LI", evidence: { part: "entry", asked, mates: ["其他", text] } }), "answer", text);
  for (const text of ["确认信息", "清空", "交上去"]) assert.equal(kindOf(text, { tagName: "LI", evidence: { part: "entry", asked, mates: ["其他", text] } }), null, text);
  assert.equal(kindOf("请选择", { tagName: "DIV", evidence: { part: "field", asked } }), "answer");
  assert.equal(kindOf("17", { tagName: "TD", evidence: { part: "day" } }), "answer");
});

test("an answer that sends, allows or publishes something is the user's", () => {
  for (const asked of ["是否现在投递该职位", "资料都核对好了吗，确认提交？", "是否允许企业查看你的在线简历", "是否授权我们向第三方提供资料", "我已阅读并同意隐私政策", "Do you want to submit your application now?", "Allow recruiters to see your profile"]) {
    assert.equal(decidesNow(asked), true, asked);
    for (const part of ["choice", "answer", "entry"] as const) assert.match(whyOf("是", { evidence: { part, asked } }), /由用户自己决定/u, `${part}: ${asked}`);
  }
  for (const asked of ["是否接受出差", "最高学历", "是否提交过我司的申请", "期望到岗时间", "Are you willing to relocate?", "Do you need a visa to apply for jobs in this country?"]) assert.equal(decidesNow(asked), false, asked);
});

test("drawn answers with a command among them are no answers", () => {
  assert.match(whyOf("就这份", { evidence: { part: "answer", asked: "操作", mates: ["就这份", "提交申请"] } }), /认不出/u);
  assert.match(whyOf("好", { evidence: { part: "answer", asked: "资料", mates: ["好", "返回修改"] } }), /看不出/u);
});

test("looking is pressed: folds, tabs, pages, filters, search and cards of jobs", () => {
  for (const [text, more] of [
    ["展开更多", {}], ["搜索", {}], ["我们如何面试", { evidence: { part: "fold" } }], ["海外岗位", { evidence: { part: "tab" } }],
    ["2", { evidence: { part: "page" } }], ["上海", { evidence: { part: "filter" } }], ["重置", { evidence: { filters: true } }],
    ["产品经理 上海 20-40k", { tagName: "DIV", evidence: { part: "card", asked: "产品经理 上海 3-5年 20-40k" } }],
  ] as Array<[string, More]>) assert.equal(kindOf(text, more), "look", text);
});

test("a card is a job only when it says so, and clearing is only for filters", () => {
  assert.equal(kindOf("张三_前端工程师.pdf", { tagName: "DIV", evidence: { part: "card", asked: "张三_前端工程师.pdf 2024-01 上传" } }), null);
  assert.equal(kindOf("重置", { around: FORM }), null);
  assert.equal(kindOf("清空", { around: FORM }), null);
});

test("what can be taken back is pressed where it stands in the form", () => {
  for (const text of ["添加教育经历", "编辑", "返回", "上一步", "存草稿", "保存", "关闭"]) assert.equal(kindOf(text, { around: FORM }), "undo", text);
  assert.equal(kindOf("取消", { evidence: { closes: true } }), "undo");
  assert.equal(kindOf("×", { evidence: { closes: true } }), "undo");
  assert.equal(kindOf("确定", { evidence: { picks: true, title: "选择城市" } }), "undo");
  assert.equal(kindOf("确定", { evidence: { typed: 3, title: "添加教育经历" } }), "undo");
  assert.equal(kindOf("否", { question: "确认提交申请吗？ 是 否" }), "undo");
  assert.equal(kindOf("上传简历"), "file");
});

test("the same words elsewhere are left to the user", () => {
  for (const [text, more] of [
    ["取消", {}], ["×", {}], ["确定", {}], ["确定", { evidence: { title: "即将进入人才地图" } }], ["确定", { question: "确认投递该职位？", evidence: { picks: true } }],
    ["保存", { evidence: { title: "投递简历" } }], ["否", { question: "要保留这份申请吗？ 保留 否" }], ["跳过", {}],
  ] as Array<[string, More]>) assert.equal(kindOf(text, more), null, `${text} ${JSON.stringify(more)}`);
});

test("a choice that reaches somebody, or a word that hands something over in a chat, is the user's", () => {
  for (const title of ["选择沟通的职位", "添加微信", "选择授权范围", "Choose who to message"]) assert.equal(kindOf("确定", { evidence: { picks: true, typed: 0, title } }), null, title);
  assert.equal(kindOf("确定", { evidence: { typed: 1, title: "添加好友" } }), null);
  for (const text of ["附件简历", "简历", "Resume"]) assert.equal(kindOf(text), null, text);
  assert.equal(kindOf("附件简历", { evidence: { part: "tab" } }), "look");
  assert.equal(kindOf("查看简历"), "look");
});

test("going on needs steps that follow", () => {
  const steps = ["第 1 步，共 3 步"];
  assert.equal(kindOf("下一步", { steps, around: FORM }), "go-on");
  assert.equal(kindOf("跳过此步", { steps, around: FORM }), "go-on");
  assert.match(whyOf("下一步", { around: FORM }), /没有写明「下一步」后面还有步骤/u);
  assert.match(whyOf("重置", { around: FORM }), /看不出点了会改掉或定下什么/u);
});

test("a plain link is followed to where it says, one whose address acts is not", () => {
  const href = "https://hr.example/jobs/3";
  assert.deepEqual(safeClick(link("前端工程师", href)), { kind: "link", to: href });
  assert.equal(safeClick(link("在这里工作是什么样", "https://hr.example/life")).kind, "link");
  for (const [text, address, more] of [
    ["查看详情", "https://hr.example/offer/accept?id=3", {}], ["我的简历", "https://hr.example/resume/refresh", {}], ["详情", "https://hr.example/x?action=submit", {}],
    ["模板", "https://hr.example/form.docx", { download: true }],
  ] as Array<[string, string, More]>) assert.equal(safeClick(link(text, address, more)).kind, null, address);
});

test("no words, only a picture, or words nobody knows: the user presses, and is told why", () => {
  assert.match(whyOf(""), /没有可读的文字/u);
  assert.match(whyOf("★"), /符号/u);
  for (const text of ["就这份", "搞定", "定了", "转交资料", "Ship it", "Let's go", "転送"]) assert.match(whyOf(text), /认不出/u, text);
});

test("words and code that tell different stories are not believed", () => {
  for (const [text, more] of [
    ["预览", { id: "btnToudi" }], ["保存", { code: "submitAll()" }], ["保存", { code: "fetch('/api/toudi/x',{method:'POST'})" }], ["展开更多", { testId: "apply-now-button" }],
    ["返回", { name: "sendResume" }],
    ["展开更多", { code: "fetch('/account/share',{method:'POST'})" }],
  ] as Array<[string, More]>) assert.match(whyOf(text, { around: FORM, ...more }), /对不上/u, `${text} ${JSON.stringify(more)}`);
  assert.equal(kindOf("保存", { around: FORM, code: "saveDraft()", id: "btnSave" }), "undo");
  assert.equal(kindOf("搜索", { code: "this.form.submit()" }), "look");
});

test("a harmless word on top of another button does not cover it", () => {
  assert.equal(kindOf("展开更多", { tagName: "SPAN", reaches: [hint("就这份")] }), null);
  assert.equal(kindOf("展开更多", { tagName: "SPAN", reaches: [hint("展开更多")] }), "look");
});
