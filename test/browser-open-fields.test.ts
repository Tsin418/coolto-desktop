import assert from "node:assert/strict";
import test from "node:test";

import { normalizeSummary, type RawFieldSummary } from "../src/desktop/main/browser/browser-element-summary.js";
import { openFieldsOf } from "../src/desktop/main/browser/browser-open-fields.js";
import { buildOverlayInjectScript } from "../src/desktop/main/browser/browser-overlay-scripts.js";
import { describeWrite, summariesToUntrustedText } from "../src/tools/browser/write-tool-helpers.js";

const field = (change: Partial<RawFieldSummary>): RawFieldSummary => ({
  fillId: "f", elementType: "input", inputType: "text", label: "", placeholder: "", required: true, ...change,
});
const radio = (label: string, text: string, checked: boolean) => field({ inputType: "radio", label, text, checked });

test("the user is told which required questions are still open and which only they may answer", () => {
  const open = openFieldsOf([
    field({ label: "姓名 *", currentValue: "林知夏" }), field({ label: "微信号", required: false }),
    field({ label: "学校 *", section: "教育经历 #2" }), radio("是", "是否服从调剂 *", false), radio("否", "是否服从调剂 *", false),
    radio("Yes", "Authorized to work?", true), radio("No", "Authorized to work?", false),
    field({ label: "身份证号 *" }), field({ label: "性别 *", elementType: "other", currentValue: "女" }),
  ]);
  // Every line carries the field it stands for, so the chat can take the user there.
  assert.equal(open.every((item) => item.fillId === "f"), true);
  assert.deepEqual(open.map(({ label, personal }) => ({ label, personal })), [
    { label: "教育经历 #2 / 学校", personal: false }, { label: "是否服从调剂", personal: false },
    { label: "身份证号", personal: true },
  ]);
  const script = buildOverlayInjectScript([], "zh-CN", open);
  assert.match(script, /还有 3 项必填要你自己完成：教育经历 #2 \/ 学校、是否服从调剂、身份证号/u);
  assert.match(buildOverlayInjectScript([], "en-US"), /const OPEN_TEXT = "";/u);
});

test("an answer to a personal question never reaches the model", () => {
  const list = normalizeSummary(field({ label: "Gender", role: "combobox", text: "Female", currentValue: "Female", problem: "Female?" }));
  assert.equal(JSON.stringify(list).includes("Female"), false);
  const choice = normalizeSummary(radio("女", "性别", true));
  assert.equal("checked" in choice, false);
  assert.equal(normalizeSummary(radio("是", "是否服从调剂", true)).checked, true);
});

test("the model hears what the page really kept", () => {
  assert.equal(describeWrite({ label: "", shown: "Lin  Zhixia", problem: "", newFields: 0 }, "Lin Zhixia"), "");
  assert.match(describeWrite({ label: "", shown: "1380013", problem: "手机号格式不正确", newFields: 2 }, "13800138000"),
    /1380013.*手机号格式不正确.*2 个字段/u);
  assert.equal(describeWrite(undefined, "x"), "");
});

test("a form inside another site's frame is named, not silently missing", () => {
  const text = summariesToUntrustedText([], { foreignFrames: ["https://boards.example/embed"] });
  assert.match(text, /https:\/\/boards\.example\/embed/u);
  assert.equal(summariesToUntrustedText([]).includes("框架"), false);
});
