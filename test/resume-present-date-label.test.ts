import assert from "node:assert/strict";
import test from "node:test";

import { missingPdfTextFragments } from "../src/resume/export/pdf-integrity.js";
import type { ResumeSourceSnapshot } from "../src/resume/source-types.js";
import { STANDARD_RESUME_TEMPLATE_SNAPSHOT } from "../src/resume/template-contract.js";
import type { ResumeStructure } from "../src/resume/types.js";
import { buildResumeSkeleton } from "../src/resume/workspace/candidate-skeleton.js";
import type { ResumeCandidateLanguage } from "../src/resume/workspace/types.js";
import {
  presentResumeContacts,
  presentResumeItem,
} from "../src/desktop/renderer/src/resume-renderer/section-presenter.js";

const CASES: ReadonlyArray<[ResumeCandidateLanguage, string]> = [
  ["zh-CN", "至今"],
  ["en-US", "Present"],
];

for (const [language, label] of CASES) {
  test(`${language} renders a present end date as ${label}`, () => {
    const source = snapshot();
    const structure = buildResumeSkeleton(source, ids(source), language);
    assert.equal(side(structure, "education", language), `2022-09 – ${label}`);
    assert.equal(side(structure, "project", language), `2024-03 – ${label}`);
    assert.equal(side(structure, "experience", language), "2023-01 – 2024-06");
    assert.ok(!JSON.stringify(structure).includes("\"present\""));
  });

  test(`${language} keeps the Experience source sentinel and passes PDF integrity`, () => {
    const source = snapshot();
    const before = JSON.stringify(source);
    const structure = buildResumeSkeleton(source, ids(source), language);
    assert.equal(JSON.stringify(source), before);
    assert.equal(
      source.experiences.find((entry) => entry.id === "edu")?.endDate,
      "present",
    );
    const rendered: Array<string | null | undefined> = [
      structure.contact?.name,
      ...presentResumeContacts(structure.contact).map((entry) => entry.text),
      ...structure.sections.flatMap((section) => [
        section.heading,
        ...section.items.flatMap((item) => {
          const view = presentResumeItem(item, section.type, language);
          return [view.primary, view.secondary, view.tertiary]
            .flatMap((line) => line ? [line.primary, line.side] : []);
        }),
      ]),
    ];
    assert.deepEqual(missingPdfTextFragments(rendered.join(" "), structure), []);
  });
}

test("real end dates and missing end dates are unchanged", () => {
  const source = snapshot();
  source.experiences = source.experiences.map((entry) =>
    entry.id === "edu" ? { ...entry, endDate: "2026-06" }
      : entry.id === "project" ? { ...entry, endDate: null }
      : entry);
  for (const [language] of CASES) {
    const structure = buildResumeSkeleton(source, ids(source), language);
    assert.equal(side(structure, "education", language), "2022-09 – 2026-06");
    assert.equal(side(structure, "project", language), "2024-03");
    assert.equal(side(structure, "experience", language), "2023-01 – 2024-06");
  }
});

function side(
  structure: ResumeStructure,
  type: "education" | "experience" | "project",
  language: string,
): string {
  const section = structure.sections.find((entry) => entry.type === type)!;
  return presentResumeItem(section.items[0]!, type, language).primary.side;
}

function ids(source: ResumeSourceSnapshot): string[] {
  return source.experiences.map((entry) => entry.id);
}

function snapshot(): ResumeSourceSnapshot {
  return {
    schemaVersion: "resume-source-snapshot-v1",
    capturedAt: "2026-12-01T00:00:00Z",
    sourceFingerprint: "present-date-snapshot",
    profile: {
      userId: "user", fullName: "Alice", contactEmail: "alice@example.com",
      phone: "1", location: null, linkedinUrl: null, githubUrl: null,
      personalWebsite: null, preferredLanguage: null, resumeStyle: null,
    },
    jd: null,
    experiences: [
      experience("edu", "education", "清华大学", "2022-09", "present"),
      experience("work", "work", "示例科技", "2023-01", "2024-06"),
      experience("project", "project", "开源项目", "2024-03", "present"),
    ],
    template: STANDARD_RESUME_TEMPLATE_SNAPSHOT,
  };
}

function experience(
  id: string,
  category: "education" | "work" | "project",
  title: string,
  startDate: string,
  endDate: string | null,
) {
  return {
    id, category, title, organization: `${title}组织`, role: "成员",
    location: "北京", startDate, endDate, tags: [], resumeSectionKey: null,
    resumeSectionLabel: null, revisionId: `revision-${id}`,
    serverRevisionHash: null, contentHash: `hash-${id}`,
    content: `${title} 的可验证事实。`, updatedAt: "2026-12-01T00:00:00Z",
  };
}
