import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { OFFER_KEEPS_ITS_STATUS } from "../src/inbox-signals/mail-tracker-rules.js";

const renderer: string = "../src/desktop/renderer/src/";
const { mailMessages } = await import(`${renderer}i18n/catalog-mail.js`) as any;
const { oldPageNameMessages } = await import(`${renderer}i18n/catalog-old-page-names.js`) as any;

const source = (path: string): string => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");

test("the refusal for an application with an offer reads in English too", () => {
  assert.ok(mailMessages[OFFER_KEEPS_ITS_STATUS]);
});

test("chats saved before JD was reworded still read in English", () => {
  for (const sentence of [
    "请基于我的全部经历生成一份不关联任何 JD 的高质量一页通用简历。",
    "【示例操作】请使用准备好的示例资料，带我体验如何保存经历、根据 JD 生成简历并追踪投递。",
  ]) assert.ok(oldPageNameMessages[sentence], sentence);
});

test("the restore report, the approval card and a missing job use the words of the pages", () => {
  assert.doesNotMatch(source("desktop/renderer/src/privacy/data-restore-view.ts"), /"JD"/u);
  assert.doesNotMatch(source("desktop/renderer/src/components/ApprovalCard.vue"), /Agent 正在/u);
  assert.doesNotMatch(source("job-assets/repository-relations.ts"), /引用 JD/u);
});
