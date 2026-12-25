import assert from "node:assert/strict";
import test from "node:test";

import type { JdFormInput } from "../src/jd/library-types.js";
import { suggestedWay } from "../src/desktop/renderer/src/apply/apply-ways.js";
import { nextWay } from "../src/desktop/renderer/src/apply/apply-carry.js";
import { openStore } from "./support/tracker-real-store.js";

const { JdSyncStore } = await import("../src/desktop/main/jd-library/jd-sync-store.js");

const NOTHING = { email: null, mailSubject: null, attachmentName: null, deadline: null };
const job = (rawText: string, sourceUrl: string | null = null) => ({ sourceUrl, rawText, delivery: NOTHING });

test("a job without a link is greeted only when its text is from a chat platform", () => {
  for (const text of ["岗位职责：写后端。点击页面上的申请职位", "网申截止：2027年1月10日", "请到官网投递简历", "负责增长产品。"]) {
    assert.equal(suggestedWay(job(text)), "web", text);
  }
  assert.equal(suggestedWay(job("张女士 · HR 立即沟通")), "chat");
  assert.equal(suggestedWay(job("BOSS直聘 打招呼前先看岗位")), "chat");
  assert.equal(suggestedWay(job("立即沟通之前请先网申")), "web", "the form wins when the posting asks for both");
  assert.equal(nextWay(job("立即沟通"), "referral"), "chat", "what the posting says beats the job before");
  assert.equal(nextWay(job("负责增长产品。"), "offline"), "offline");
});

test("the link pasted in the apply panel is stored with the job under the usual address rules", async (t) => {
  const store = await openStore();
  t.after(() => store.close());
  const jds = new JdSyncStore(store, () => undefined);
  const form: JdFormInput = { title: "后端开发", rawText: "负责服务端。\n熟悉 Java", company: "星河", location: null, sourceUrl: null, required: ["熟悉 Java"], preferred: [] };
  const { jdId } = await jds.proposals.execute((await jds.proposals.prepareCreate(form)).id);
  const before = (await jds.getJd(jdId)).requirements;
  for (const [typed, reason] of [["", /网址/u], ["不是网址", /完整的网址/u], ["ftp://jobs.example.com/1", /http/u], ["https://a:b@jobs.example.com/1", /密码/u],
    ["12345", /完整的网址/u], ["hr@example.com", /邮箱地址/u], ["https://a.example.com/1 复制打开", /网址本身/u]] as const) {
    await assert.rejects(jds.proposals.saveLink(jdId, typed), reason, typed);
  }
  await jds.proposals.saveLink(jdId, "  jobs.example.com/apply/9?utm_source=x ");
  const saved = await jds.getJd(jdId);
  assert.equal(saved.sourceUrl, "https://jobs.example.com/apply/9");
  assert.deepEqual(saved.requirements, before);
});

test("duties that merely name chats or a platform do not bring a greeting", () => {
  for (const text of ["负责在线沟通系统的开发", "负责私信、评论等社区功能研发", "熟悉微聊 IM SDK 者优先", "聊一聊：团队氛围很好。请发送简历至 HR",
    "产品负责 BOSS直聘 竞品分析", "打招呼话术设计与运营优化", "运营私聊社群，维护用户", "负责加微信支付接入", "加微信生态的小程序开发经验",
    "招聘专员：负责在BOSS直聘发布岗位、打招呼、邀约面试", "欢迎参与私信功能的设计"]) {
    assert.equal(suggestedWay(job(text)), "web", text);
  }
  for (const text of ["感兴趣的同学请直接私信我", "有意者加微信 abc123 沟通", "欢迎打招呼，看到秒回", "BOSS直聘上看到的岗位", "加微信：hr_zhang88"]) {
    assert.equal(suggestedWay(job(text)), "chat", text);
  }
});
