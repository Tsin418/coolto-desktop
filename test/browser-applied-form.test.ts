import assert from "node:assert/strict";
import test from "node:test";

import "./support/browser-electron-stub.js";
const { appliedNames } = await import("../src/desktop/main/browser/browser-applied-names.js");
const { BrowserFormGuide } = await import("../src/desktop/main/browser/browser-form-guide.js");

test("company and role come from the form's heading and title; what is unsure stays empty", () => {
  assert.deepEqual(appliedNames({ title: "网申 - 南山汽车", lines: ["南山汽车 · 软件开发工程师 网申表"] }),
    { companyName: "南山汽车", roleName: "软件开发工程师" });
  assert.deepEqual(appliedNames({ title: "后端开发工程师 - 云舟网络 | 在线申请", lines: ["基本信息"] }),
    { companyName: "云舟网络", roleName: "后端开发工程师" });
  assert.deepEqual(appliedNames({ title: "网申 - 南山汽车", lines: ["填写申请表"] }), { companyName: "南山汽车" });
  assert.deepEqual(appliedNames({ title: "在线申请", lines: ["基本信息", "投递成功"] }), {});
});

const field = (name: string) => ({ name, type: "text" });
const facts = (over: object) => ({ url: "https://hr.example/apply/9", title: "网申 - 南山汽车", fields: [field("姓名"), field("手机号码"), field("邮箱")],
  buttons: [], lines: ["南山汽车 · 软件开发工程师 网申表"], hasPassword: false, ...over });

test("the page remembered for a record is the form, never the page after submitting", async () => {
  let shown = facts({});
  const contents = { getURL: () => shown.url } as never;
  const guide = new BrowserFormGuide({ page: () => ({ tabId: "t", contents }), read: async () => shown as never,
    goOn: () => undefined, changed: () => undefined });
  await guide.look();
  shown = facts({ url: "https://hr.example/submit/9", title: "投递成功", fields: [], lines: ["投递成功"] });
  await guide.look();
  assert.equal(guide.view()?.notice, "sent");
  assert.deepEqual([guide.appliedPage()?.url, guide.appliedPage()?.title], ["https://hr.example/apply/9", "网申 - 南山汽车"]);
});

test("a label of the form, a value in it or a job board is never taken for the company", () => {
  for (const [title, lines, roleName] of [
    ["算法工程师", ["推荐公司"], "算法工程师"], ["运营专员", ["最近一家公司"], "运营专员"],
    ["软件开发工程师", ["外语能力", "计算机信息"], "软件开发工程师"], ["测试工程师", ["是否服从分配到子公司"], "测试工程师"],
    ["设计师", ["作品信息"], "设计师"], ["投递简历", ["毕业院校", "清华大学"], undefined],
    ["Java开发工程师_招聘_前程无忧网络", [], "Java开发工程师"], ["招聘系统 - 北森云计算有限公司", ["产品经理"], "产品经理"],
  ] as const) {
    assert.deepEqual(appliedNames({ title, lines: [...lines] }), roleName ? { roleName } : {}, title);
  }
  assert.deepEqual(appliedNames({ title: "在线申请", lines: ["星河科技有限公司"] }), { companyName: "星河科技有限公司" });
  assert.deepEqual(appliedNames({ title: "Careers at Foo Labs", lines: ["Backend Developer"] }), { companyName: "Foo Labs", roleName: "Backend Developer" });
});
