import { strict as assert } from "node:assert";
import { test } from "node:test";

import {
  compareEducation,
  orderResumeSourceExperiences,
} from "../src/resume/education-order.js";
import type { ResumeSourceExperienceSnapshot } from "../src/resume/source-types.js";

function education(
  id: string,
  startDate: string | null,
  endDate: string | null,
): ResumeSourceExperienceSnapshot {
  return {
    id,
    category: "education",
    title: id,
    organization: null,
    role: null,
    location: null,
    startDate,
    endDate,
    tags: [],
    resumeSectionKey: "education",
    resumeSectionLabel: "教育经历",
    revisionId: `rev-${id}`,
    serverRevisionHash: null,
    contentHash: `hash-${id}`,
    content: "",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function order(...items: ResumeSourceExperienceSnapshot[]): string[] {
  return orderResumeSourceExperiences(items).map((item) => item.id);
}

test("a degree without an end date is ordered by its start date", () => {
  assert.deepEqual(
    order(education("bachelor", "2015-09", "2019-06"), education("phd", "2023-09", null)),
    ["phd", "bachelor"],
  );
  assert.deepEqual(
    order(education("phd", "2023-09", ""), education("bachelor", "2015-09", "2019-06")),
    ["phd", "bachelor"],
  );
  assert.deepEqual(
    order(education("exchange", "2017-02", null), education("master", "2020-09", "2022-06")),
    ["master", "exchange"],
  );
});

test("a missing end date is not treated as present", () => {
  assert.deepEqual(
    order(education("phd", "2023-09", null), education("current", "2021-09", "present")),
    ["current", "phd"],
  );
  assert.deepEqual(
    order(education("phd", "2023-09", null), education("current", "2021-09", "至今")),
    ["current", "phd"],
  );
});

test("education ordering stays a consistent total order", () => {
  const items = [
    education("a", "2010-09", "2020-06"),
    education("b", "2018-09", "2019-06"),
    education("c", "2015-09", null),
    education("d", null, null),
    education("e", "2023-09", null),
  ];
  for (let rotation = 0; rotation < items.length; rotation += 1) {
    const rotated = [...items.slice(rotation), ...items.slice(0, rotation)];
    assert.deepEqual(
      [...rotated].sort(compareEducation).map((item) => item.id),
      ["e", "a", "b", "c", "d"],
      `rotation ${rotation}`,
    );
  }
});
