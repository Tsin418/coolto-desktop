import assert from "node:assert/strict";
import { test } from "node:test";
import { presentResumeItem } from "../src/resume/render/item-presentation.js";
// A subject that ends like a degree field ("心理学", "天文学") is printed whole.
const page = (title: string, organization: string, role: string | null, language: string) => {
  const shown = presentResumeItem({ id: "e", title, organization, role, bullets: [] } as never, "education", language);
  return [shown.primary.primary, shown.secondary?.primary ?? ""].join(" / ");
};
test("心理学硕士", () => assert.equal(page("心理学硕士", "北京大学", null, "zh-CN"), "北京大学 · 硕士 / 心理学"));
test("物理学博士", () => assert.equal(page("物理学博士", "南京大学", null, "zh-CN"), "南京大学 · 博士 / 物理学"));
test("天文学博士 is no Doctor of Arts", () =>
  assert.doesNotMatch(page("南京大学", "天文学", "天文学博士", "en-US"), /Doctor of Arts/u));
