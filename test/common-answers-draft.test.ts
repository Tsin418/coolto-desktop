import assert from "node:assert/strict";
import test from "node:test";

import type { Context } from "@earendil-works/pi-ai";

import { AnswerDraftService } from "../src/desktop/main/answers/answer-draft-service.js";

const experience = (id: string, content: string, over: object = {}) => ({
  id, title: `项目 ${id}`, organization: "示例公司", role: "后端", startDate: "2024-01", endDate: "present",
  status: "active", deletedAt: null, syncStatus: "clean", currentRevision: { content }, ...over,
});

function service(experiences: ReturnType<typeof experience>[], reply: object = { content: [{ type: "text", text: "初稿" }], stopReason: "stop" }) {
  const asked: Context[] = [];
  const reader = {
    searchExperiences: async () => ({ items: experiences, nextCursor: null }),
    getExperience: async (id: string) => experiences.find((item) => item.id === id)!,
  };
  const profile = async () => ({ careerTargets: [{ role: "平台工程师", industries: ["云计算"], locations: [], isPrimary: true }], phone: "13800000000" });
  const drafts = new AnswerDraftService(reader as never, profile as never, async (context) => { asked.push(context); return reply as never; });
  return { drafts, asked };
}
const motivation = { category: "motivation" as const, question: "为什么应聘这个岗位？" };

test("a draft is written from the usable experiences and the target, in one request without tools", async () => {
  const { drafts, asked } = service([
    experience("1", `重构了订单系统\n\n【材料指纹：${"a".repeat(64)}】`),
    experience("2", "有冲突的内容", { syncStatus: "conflict" }),
  ]);
  assert.equal(await drafts.draft(motivation), "初稿");
  const text = JSON.stringify(asked);
  assert.equal(asked.length, 1);
  assert.equal(asked[0]!.tools, undefined);
  assert.match(text, /重构了订单系统/u);
  assert.match(text, /平台工程师、云计算/u);
  assert.match(text, /为什么应聘这个岗位/u);
  assert.doesNotMatch(text, /有冲突的内容|材料指纹|13800000000/u, "contact details are not needed to write an answer");
});

test("nothing is asked of the model when it could only invent", async () => {
  const empty = service([]);
  await assert.rejects(empty.drafts.draft(motivation), /还没有经历可以参考/u);
  const filled = service([experience("1", "内容")]);
  await assert.rejects(filled.drafts.draft({ category: "salary_range", question: "期望薪资" }), /只有你自己知道/u);
  await assert.rejects(filled.drafts.draft({ category: "other", question: "你的性别？" }), /不会保存/u);
  await assert.rejects(filled.drafts.draft({ ...motivation, question: "  " }), /先写下问题/u);
  assert.deepEqual([...empty.asked, ...filled.asked], []);
});

test("a long library is cut to what the request holds, and a failed request says why", async () => {
  const many = service(Array.from({ length: 30 }, (_, index) => experience(String(index), "长".repeat(5_000))));
  await many.drafts.draft(motivation);
  assert.ok(JSON.stringify(many.asked).length < 20_000);
  const failed = service([experience("1", "内容")], { content: [], stopReason: "error", errorMessage: "模型服务账户余额不足" });
  await assert.rejects(failed.drafts.draft(motivation), /余额不足/u);
});
