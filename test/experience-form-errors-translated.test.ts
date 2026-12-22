import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { experienceValidationIssues } from "../src/experience/validation.js";
import type { ExperienceProposalSnapshot } from "../src/experience/maintenance-types.js";
import { knownTexts } from "../src/desktop/renderer/src/i18n/locale.js";

const valid: ExperienceProposalSnapshot = {
  id: "x", category: "work", title: "t", content: "c", organization: null, role: null, location: null,
  startDate: null, endDate: null, tags: [], resumeSectionKey: null, resumeSectionLabel: null,
  status: "active", revisionId: "r", revisionHash: "h",
};
const LONG = "长".repeat(201);

function messages(over: Partial<ExperienceProposalSnapshot>): string[] {
  return experienceValidationIssues({ ...valid, ...over }).map((issue) => issue.message);
}

test("every message of the experience form has an English text", () => {
  const all = [
    ...messages({ category: "x" as never, status: "x" as never, title: "", content: "" }),
    ...messages({ organization: LONG, role: LONG, location: LONG, tags: [""] }),
    ...messages({ tags: Array.from({ length: 41 }, (_, index) => `t${index}`) }),
    ...messages({ startDate: "2024", endDate: "2024-02-31" }),
    ...messages({ startDate: "2024-05", endDate: "2024-01" }),
  ];
  assert.equal(new Set(all).size, 12);
  assert.deepEqual([...new Set(all)].filter((text) => !knownTexts()[text]), []);
});

test("the form translates what it reports", () => {
  for (const file of ["ExperienceEditor", "ExperienceDateFields", "ExperienceTagEditor"]) {
    const source = readFileSync(`src/desktop/renderer/src/components/${file}.vue`, "utf8");
    assert.match(source, /\$t\(errors/u);
    assert.doesNotMatch(source, /\{\{\s*(?:errors(?:\.|\[)|message\s*\}\})/u, `${file} shows a message untranslated`);
  }
});
