import assert from "node:assert/strict";
import test from "node:test";

import { missingPdfTextFragments } from "../src/resume/export/pdf-integrity.js";
import { presentResumeItem } from
  "../src/desktop/renderer/src/resume-renderer/section-presenter.js";
import type { ResumeSectionItem, ResumeStructure } from "../src/resume/types.js";

// Integrity must compare against what the renderer prints: section headings in
// uppercase, "公司 · 城市" as two cells, no default-ignorable code points. Text
// that is really absent from the PDF must still fail.

test("a custom heading printed in uppercase counts as present; a missing one does not", () => {
  const structure = resume("en-US", "Leadership & Awards", workItem({}));
  const printed = "Alex Chen LEADERSHIP & AWARDS Acme Labs Engineer 2024.01 2025.06";
  assert.deepEqual(missingPdfTextFragments(printed, structure), []);
  assert.deepEqual(
    missingPdfTextFragments("Alex Chen Acme Labs Engineer 2024.01 2025.06", structure),
    ["Leadership & Awards"],
  );
});

test("case-insensitive headings do not loosen body text matching", () => {
  const structure = resume("en-US", "Projects", workItem({ title: "iOS Engineer" }));
  assert.deepEqual(
    missingPdfTextFragments("Alex Chen PROJECTS Acme Labs IOS ENGINEER 2024.01 2025.06", structure),
    ["iOS Engineer"],
  );
});

test("an organization with its city is expected as the two cells the renderer prints", () => {
  const item = workItem({ organization: "示例科技有限公司 · 深圳", location: null });
  const shown = presentResumeItem(item, "experience", "zh-CN");
  assert.equal(shown.primary.primary, "示例科技有限公司");
  assert.equal(shown.secondary?.side, "深圳");
  const structure = resume("zh-CN", "工作经历", item);
  // pdf.js reads the date separator from whatever fallback font Chromium used.
  const printed = "Alex Chen 工作经历 示例科技有限公司 2024.01 ‒ 2025.06 Engineer 深圳";
  assert.deepEqual(missingPdfTextFragments(printed, structure), []);
  assert.deepEqual(
    missingPdfTextFragments("Alex Chen 工作经历 示例科技有限公司 2024.01 2025.06 Engineer", structure),
    ["深圳"],
  );
});

test("a blank title falls back to the role in the page and in the integrity check", () => {
  const item = workItem({ title: "", role: "Data Engineer" });
  assert.equal(presentResumeItem(item, "experience").secondary?.primary, "Data Engineer");
  const structure = resume("en-US", "Experience", item);
  assert.deepEqual(
    missingPdfTextFragments("Alex Chen EXPERIENCE Acme Labs Data Engineer 2024.01 2025.06", structure),
    [],
  );
  assert.deepEqual(
    missingPdfTextFragments("Alex Chen EXPERIENCE Acme Labs 2024.01 2025.06", structure),
    ["Data Engineer"],
  );
});

test("code points that print nothing are ignored on both sides; other text is not", () => {
  const item = workItem({});
  item.bullets = [{
    id: "b1",
    text: "Built a dash­board for co​ordination; shipped a ❤️ feature.",
    matched_jd_requirement_ids: [],
  }];
  const structure = resume("en-US", "Experience", item);
  const header = "Alex Chen EXPERIENCE Acme Labs Engineer 2024.01 2025.06";
  assert.deepEqual(
    missingPdfTextFragments(`${header} Built a dashboard for coordination; shipped a ❤ feature.`, structure),
    [],
  );
  assert.equal(
    missingPdfTextFragments(`${header} Built a dashboard for collaboration; shipped a ❤ feature.`, structure)
      .length,
    1,
  );
});

function resume(
  language: string,
  heading: string,
  item: ResumeSectionItem,
): ResumeStructure {
  return {
    language,
    contact: { name: "Alex Chen", email: null, phone: null, location: null },
    sections: [{ id: "section-1", type: "experience", heading, items: [item] }],
  };
}

function workItem(overrides: Partial<ResumeSectionItem>): ResumeSectionItem {
  return {
    id: "item-1",
    title: "Engineer",
    organization: "Acme Labs",
    role: null,
    location: null,
    start_date: "2024.01",
    end_date: "2025.06",
    source_experience_id: "exp-1",
    bullets: [],
    raw_text: null,
    ...overrides,
  };
}
