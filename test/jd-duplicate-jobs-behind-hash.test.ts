import assert from "node:assert/strict";
import test from "node:test";

import { findDuplicateJd } from "../src/jd/duplicates.js";

// A career site that is one program names its job after the "#". Another id there is another job;
// a tracking parameter there is not.

const job = (id: string, title: string, sourceUrl: string, asks: string[]) => ({
  id, title, company: "青橙数科", sourceUrl,
  rawText: `${title}\n青橙数科\n任职要求：\n${asks.map((ask, index) => `${index + 1}、${ask}`).join("\n")}`,
});

test("two jobs of one site that differ in the id after the # are two jobs", () => {
  const saved = job("a", "数据工程师", "https://careers.qingcheng.example/#/position/detail?id=1024", ["本科及以上学历", "熟悉Spark", "3年以上数据开发经验"]);
  const next = job("b", "测试工程师", "https://careers.qingcheng.example/#/position/detail?id=2048", ["本科及以上学历", "熟悉接口测试", "会写自动化脚本"]);
  assert.equal(findDuplicateJd(next, [saved]), null);
});

test("the same job with a tracking parameter after the # is still one job", () => {
  const asks = ["本科及以上学历", "熟悉Spark"];
  const saved = job("a", "数据工程师", "https://careers.qingcheng.example/#/position/detail?id=1024", asks);
  const again = { ...job("b", "数据工程师（急招）", "https://careers.qingcheng.example/#/position/detail?id=1024&utm_source=wechat", asks), company: null };
  assert.equal(findDuplicateJd(again, [saved])?.reason, "same_url");
});
