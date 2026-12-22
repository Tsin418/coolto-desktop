import assert from "node:assert/strict";
import test from "node:test";

import type { BrowserAgentController } from "../src/browser/agent-control-types.js";
import type { BrowserPageOperator } from "../src/browser/types.js";
import { createRecruitingFormTools } from "../src/tools/browser/recruiting-form-tools.js";

const URL = "https://boss-zhipin.test/jobs/backend-engineer/apply";
const LABELS = ["Full name", "出生日期", "Birth date", "Current salary", "National ID", "Expected salary"];

test("personal fields on a recruiting form are marked for the user and never written", async () => {
  const written: string[] = [];
  const formFields = LABELS.map((label, index) => ({
    label, name: `f${index}`, inputType: "text", placeholder: "", required: false,
  }));
  const tab = {
    id: "tab-1", title: "Apply", url: URL, isActive: true, isLoading: false,
    canGoBack: false, canGoForward: false,
  };
  const browser = {
    getActiveTab: () => tab,
    snapshot: async () => ({
      tab, page: { url: URL, title: "Apply for Backend Engineer", text: "Application form", formFields },
      accessibility: [], accessibilityTruncated: false,
    }),
  } as unknown as BrowserAgentController;
  const operator = {
    isWriteAccessGranted: () => true, checkWriteAccess: () => ({ ok: true }),
    readFrameSummary: async () => ({ sameOriginFrames: 0, crossOriginFrames: 0, openShadowRoots: 0 }),
    tagElements: async () => formFields.map((field) => ({
      fillId: field.name, elementType: "input", inputType: "text", label: field.label,
      placeholder: "", required: false, currentValue: "",
    })),
    fillField: async (fillId: string) => { written.push(fillId); },
    getFillLog: () => [], isReviewing: () => false,
  } as unknown as BrowserPageOperator;
  const tools = createRecruitingFormTools({ browser, operator });
  const run = (name: string, params: Record<string, unknown>) =>
    tools.find((tool) => tool.name === name)!.execute!("call", params as never);

  const view = (await run("browser_recruiting_form_observe", {})).details as {
    fields: Array<{ label: string; kind: string; writable: boolean }>;
  };
  assert.deepEqual(view.fields.filter((field) => field.writable).map((field) => field.label),
    ["Full name", "Expected salary"]);
  for (const index of [1, 2, 3, 4]) {
    await assert.rejects(
      run("browser_recruiting_form_fill", { fillId: `f${index}`, value: "x" }), /sensitive_field/u,
    );
  }
  assert.deepEqual(written, []);
});
