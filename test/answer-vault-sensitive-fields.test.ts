import assert from "node:assert/strict";
import test from "node:test";

import {
  AgentHarnessStateRepository,
  MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import { AnswerVaultStore } from "../src/agent-task/answer-vault-store.js";
import { recognizeRecruitingPage } from "../src/browser/recruiting-page-recognition.js";

function store() {
  return new AnswerVaultStore(
    "owner-1",
    new AgentHarnessStateRepository("owner-1", new MemoryAgentHarnessStatePersistence()),
  );
}

const FORBIDDEN_QUESTIONS: Array<[string, string]> = [
  ["Passport number", "E12345678"],
  ["Social Security Number (SSN)", "123-45-6789"],
  ["SSN", "123-45-6789"],
  ["证件号码", "110101199001011234"],
  ["是否残疾人", "否"],
  ["是否退役军人", "否"],
  ["民族", "汉族"],
  ["Are you Hispanic or Latino?", "No"],
  ["Ethnicity", "Asian"],
  ["Race", "Asian"],
  ["Have you ever been convicted of a felony?", "No"],
  ["Criminal conviction history", "None"],
  ["Ｐａｓｓｐｏｒｔ　ｎｏ.", "E12345678"],
  ["ＳＳＮ", "123-45-6789"],
];

for (const [questionKey, value] of FORBIDDEN_QUESTIONS) {
  test(`Answer Vault refuses forbidden field: ${questionKey}`, async () => {
    await assert.rejects(
      store().validate({ category: "visa", questionKey, value, scopeDomains: [] }),
      /不会保存/u,
    );
  });
}

test("Answer Vault still refuses the previously listed terms", async () => {
  for (const questionKey of [
    "EEO survey", "Disability status", "Veteran status", "Gender", "Religion",
    "Date of birth", "Marital status", "Account password", "One-time code",
    "身份证", "护照号", "残障", "退伍", "种族", "宗教", "性别", "出生日期", "婚姻",
    "Background check consent", "Criminal record", "Signature",
  ]) {
    await assert.rejects(
      store().validate({ category: "visa", questionKey, value: "x", scopeDomains: [] }),
      /不会保存/u, questionKey,
    );
  }
});

test("Answer Vault keeps ordinary job facts storable", async () => {
  for (const [questionKey, value] of [
    ["Expected salary", "40k"], ["Are you authorized to work in Canada?", "Yes"],
    ["Notice period", "1 month"], ["期望薪资", "40k"], ["Languages", "English, 中文"],
  ]) {
    await store().validate({ category: "salary_range", questionKey: questionKey!, value: value!, scopeDomains: [] });
  }
});

function formPage(label: string) {
  const origin = "https://boss-zhipin.test";
  return recognizeRecruitingPage({
    origin, url: `${origin}/jobs/backend-1/apply`, title: "Apply - Backend Engineer",
    headings: ["Application"], landmarks: [], accessibility: [],
    formSummaries: [{ label, name: "field", inputType: "text", required: true }],
    frameShadowSummary: { sameOriginFrames: 0, crossOriginFrames: 0, openShadowRoots: 0 },
    observationHash: "observation-1",
  });
}

test("recruiting page recognition keeps its own takeover list", () => {
  // Widening recognition changes when managed apply hands a page to the user,
  // so the vault's stricter list must not leak into it.
  for (const label of ["民族", "Gender", "残疾情况", "Social Security", "婚姻状况", "身份证号"]) {
    assert.equal(formPage(label).surfaceKind, "sensitive_question", label);
  }
  for (const label of ["First name", "上传证件照", "出生日期", "Criminal Justice Analyst experience"]) {
    assert.equal(formPage(label).surfaceKind, "application_form", label);
  }
});
