import assert from "node:assert/strict";
import test from "node:test";

import { remarkAsksPersonal, sendsWhenAnswered } from "../src/browser/field-remark.js";
import { plainWords } from "../src/browser/plain-words.js";
import { privateNumberIn } from "../src/browser/private-number.js";
import { isUserOnlyField, isUserOnlyFieldText } from "../src/browser/user-only-field-policy.js";
import { isUserOnlyStatement } from "../src/browser/user-only-statement.js";
import { evaluateClickTarget, isActionEntry } from "../src/desktop/main/browser/browser-click-guards.js";
import type { ClickTargetHint } from "../src/desktop/main/browser/browser-click-target.js";

const button = (text: string, more: Partial<ClickTargetHint> = {}): ClickTargetHint => ({
  tagName: "BUTTON", type: "button", typeAttribute: "button", role: null, ariaLabel: "", text, value: "", name: "", id: "", testId: "",
  title: "", href: "", className: "", download: false, inForm: false, ...more,
});
const allows = (text: string, more?: Partial<ClickTargetHint>) => evaluateClickTarget(button(text, more), "https://hr.example").allow;
const field = (more: object) => isUserOnlyField({ names: [], group: "", autocomplete: "", choices: [], password: false, ...more });

test("buttons that send are refused in slang, in other languages and in letters that only look alike", () => {
  for (const text of ["海投", "秒投", "立即投", "确认发出", "呈交", "送审", "エントリー", "この内容で申し込む", "Lodge application", "Hand in", "Place application",
    "\u0405ubmit", "Bewerbung abschicken", "Envoyer ma candidature", "Отправить", "지원하기", "投遞履歷", "\u202E交提\u202C", "提\u200B交", "注销账号", "清空简历", "撤回投递"]) {
    assert.equal(allows(text), false, text);
  }
  for (const text of ["保存", "儲存", "下書き保存", "Save draft", "保存并预览", "投资经历", "编辑求职意向", "展开更多", "エントリーシートを見る", "Browse files", "Add file"]) {
    assert.equal(allows(text), true, text);
  }
});

test("a yes under a question to delete or withdraw is the user's, a no is not", () => {
  for (const [text, asks] of [["是", "确定删除这段经历吗？ 是 否"], ["确定", "确认要删除附件简历？删除后不可恢复 确定 取消"], ["Yes", "Are you sure you want to withdraw? Yes No"],
    ["离开", "确定要离开此页吗？ 离开 留下"], ["OK", "Discard your changes? OK Cancel"]] as const) {
    assert.equal(allows(text, { asks }), false, `${text} · ${asks}`);
  }
  assert.equal(allows("否", { asks: "确定删除这段经历吗？ 是 否" }), true);
  assert.equal(allows("是", { asks: "是否离开过上一家公司？ 是 否" }), true);
  assert.equal(allows("是", { asks: "是否接受出差？ 是 否" }), true);
});

test("an entry of a list that does something is no answer", () => {
  for (const text of ["提交申请", "撤回申请", "立即沟通", "交换微信", "删除简历", "马上投递这个岗位"]) assert.equal(isActionEntry(text), true, text);
  for (const text of ["主动投递", "招聘网站投递", "申请中", "一周内", "沟通", "电话沟通", "已提交离职", "Post Graduate"]) assert.equal(isActionEntry(text), false, text);
});

test("personal questions are the user's in other languages and spellings", () => {
  for (const name of ["身份證號碼", "性 別", "身\u200B份证号", "生年月日", "マイナンバー", "パスワード", "생년월일", "Geburtsdatum", "Nationalité", "Estado civil", "开户行及卡号", "支付宝账号",
    "CVV", "紧急联系人电话", "緊急聯絡人姓名", "Emergency contact phone", "Next of kin", "父亲姓名", "配偶工作单位", "证明人联系电话", "Referee's email", "户口所在地"]) {
    assert.equal(isUserOnlyFieldText(name), true, name);
  }
  for (const name of ["姓　名", "推荐人姓名", "内推码", "联系电话", "紧急程度说明", "希望年収", "期望薪資", "Reference number", "银行实习经历", "密码学研究经历",
    "父母是否支持异地工作", "姓名（与身份证一致）", "Name as shown on your passport", "Emergency medicine experience"]) {
    assert.equal(isUserOnlyFieldText(name), false, name);
  }
});

test("a plain field in the block of somebody else, and one whose help asks for an ID, are the user's", () => {
  assert.equal(field({ names: ["姓名"], heading: "紧急联系人" }), true);
  assert.equal(field({ names: ["手机"], heading: "證明人 #2" }), true);
  assert.equal(field({ names: ["姓名"], heading: "证明人" }), false);
  assert.equal(field({ names: ["姓名"], heading: "基本信息" }), false);
  assert.equal(field({ names: ["补充信息"], remark: "补充信息\n请填写您的身份证号码，用于办理入职" }), true);
  assert.equal(remarkAsksPersonal("姓名\n请务必与身份证一致"), false);
  assert.equal(remarkAsksPersonal("附加说明\n请勿填写身份证号等敏感信息"), false);
});

test("only a page that says answering already sends is left alone", () => {
  for (const text of ["选择后将自动提交申请", "填写完成后自动投递", "上传成功后系统将自动投递该职位", "Your application will be submitted automatically once you select an answer."]) {
    assert.notEqual(sendsWhenAnswered(text), "", text);
  }
  for (const text of ["填写内容会自动保存", "上传简历后自动解析", "本页不会自动提交", "倒计时结束后自动提交", "点击「提交」后立即投递", "Resume is parsed automatically"]) {
    assert.equal(sendsWhenAnswered(text), "", text);
  }
});

test("ID and card numbers are found by their check digit, other long numbers are not", () => {
  assert.equal(privateNumberIn("证件 11010519491231002X"), "证件号码");
  assert.equal(privateNumberIn("1101 0519 4912 3100 2X"), "证件号码");
  assert.equal(privateNumberIn("卡号 6222 0212 3456 7890 128"), "银行卡号");
  assert.equal(privateNumberIn("4111-1111-1111-1111"), "银行卡号");
  for (const text of ["13800000000", "+86 138 0000 0000", "110105194912310021", "4111111111111112", "学号 2019302110123", "https://orcid.org/0000-0002-1825-0097"]) {
    assert.equal(privateNumberIn(text), "", text);
  }
});

test("declarations in other languages are the user's", () => {
  for (const text of ["我已閱讀並同意《隱私權政策》", "本人確認以上資料屬實", "利用規約に同意します", "개인정보 수집 및 이용에 동의합니다", "Ich stimme der Datenschutzerklärung zu", "J'accepte la politique de confidentialité"]) {
    assert.equal(isUserOnlyStatement(text), true, text);
  }
  assert.equal(isUserOnlyStatement("接受出差"), false);
});

test("words are read as they are shown", () => {
  assert.equal(plainWords("性　別"), "性别");
  assert.equal(plainWords("S u b m i t"), "Submit");
  assert.equal(plainWords("Опыт работы"), "Опыт работы");
});
