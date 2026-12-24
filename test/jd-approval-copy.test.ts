import assert from "node:assert/strict";
import test from "node:test";

import { createJdSaveApprovalDraft } from "../src/jd/approval-draft.js";
import { JdProposalStore } from "../src/jd/proposal-store.js";

test("JD save approval copy says the JD stays on this device", () => {
  const proposal = new JdProposalStore().create(
    "原始 JD 文本", "高级前端工程师", null, null, [],
    { kind: "pasted", url: null },
  );
  const { title, description } = createJdSaveApprovalDraft(proposal);
  assert.equal(title, "保存岗位描述");
  assert.equal(description, "接受后保存到这台电脑上的「我的岗位」。");
  for (const text of [title, description]) {
    assert.doesNotMatch(text, /云|上传|同步/u);
  }
});

// The Agent filled in a company nobody had written, and the card showed it like any other fact.
test("the card points out a company that the posting does not name", () => {
  const rows = (rawText: string, company: string) => createJdSaveApprovalDraft(new JdProposalStore().create(
    rawText, "数据分析师", company, null, [], { kind: "pasted", url: null },
  )).preview!.summary!.map(({ label }) => label);
  const doubt = "原文没有写这个公司名，请核对";
  assert.ok(rows("数据分析师 25-40K 深圳", "星河科技").includes(doubt));
  assert.ok(!rows("青橙数科招数据分析师", "深圳青橙数科有限公司").includes(doubt));
  assert.ok(!rows("At Northwind  Harbor we help ports", "Northwind Harbor Ltd.").includes(doubt));
});

// The card for a job from the chat showed "responsibility" between Chinese words.
test("every category a job requirement can carry is worded on the card, in both languages", async () => {
  const { approvalFieldValue } = await import(
    new URL("../src/desktop/renderer/src/app/approval-field-value.ts", import.meta.url).href);
  const { appLocale } = await import(new URL("../src/desktop/renderer/src/i18n/locale.ts", import.meta.url).href);
  const before = appLocale.value;
  const shown = (locale: string) => {
    appLocale.value = locale;
    return ["qualification", "responsibility", "technology", "domain", "soft_skill", "other"]
      .map((value) => approvalFieldValue({ label: "分类", value }));
  };
  try {
    assert.deepEqual(shown("zh-CN"), ["任职资格", "职责", "技术", "业务领域", "软技能", "其他"]);
    assert.deepEqual(shown("en-US"), ["Qualification", "Responsibility", "Technology", "Domain", "Soft skills", "Other"]);
  } finally { appLocale.value = before; }
});
