import assert from "node:assert/strict";
import test from "node:test";

import type { ExperienceDetail } from "../src/api/types.js";
import { buildExperienceUpdate } from "../src/desktop/main/experience-library/experience-write-mapping.js";
import type { LocalEntity } from "../src/desktop/main/sync/local-sync-types.js";
import { createExperienceMaintenanceApprovalDraft } from "../src/experience/maintenance-approval.js";
import type { ExperienceWriteProposal } from "../src/experience/maintenance-types.js";
import { splitMaterialMarkers, stripMaterialMarkers } from "../src/experience/material-content.js";
import { experienceMatchContext, filterExperienceCatalog } from "../src/experience/timeline-model.js";
import { createGetExperienceTool } from "../src/tools/get-experience.js";
import { createSearchExperiencesTool } from "../src/tools/search-experiences.js";

const FINGERPRINT = `【材料指纹：${"a".repeat(64)}】`;
const CITATION = JSON.stringify({
  schema: "material.citation", version: 1, ownerId: "owner-1", materialId: "mat_1",
  materialHash: "b".repeat(64), materialVersion: 1, location: { kind: "section", sectionLabel: "全文" },
});
const TEXT = "负责支付网关重构。\n\n接口耗时从 380ms 降到 120ms。";
const STORED = `${TEXT}\n\n${FINGERPRINT}\n\n【材料引用】mat_1\n${CITATION}`;

function experience(content: string): ExperienceDetail {
  const revision = {
    id: "rev-1", experienceId: "exp-1", content, source: "import" as const,
    revisionHash: "hash-1", factBankStatus: "confirmed" as const, createdAt: "2026-01-01T00:00:00.000Z",
  };
  return {
    id: "exp-1", category: "work", title: "后端工程师", organization: null, role: null, location: null,
    startDate: null, endDate: null, tags: [], status: "active", currentRevisionId: "rev-1",
    currentRevision: revision, revisions: [revision], resumeSectionKey: null, resumeSectionLabel: null,
    createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", deletedAt: null,
  } as unknown as ExperienceDetail;
}

// Linking a material appended its id and one JSON object per citation to the experience text, and
// everything that shows or sends the text repeated them.
test("the link a material leaves in an experience is not part of the text", () => {
  assert.equal(stripMaterialMarkers(STORED), TEXT);
  assert.equal(
    stripMaterialMarkers(`${TEXT}\n\n【材料引用】mat_1\n${CITATION}\n${CITATION}\n\n后来补充的一段。`)
      .replace(/\n{2,}/gu, "\n\n"),
    `${TEXT}\n\n后来补充的一段。`,
  );
});

test("text the user wrote is never taken for a marker", () => {
  for (const text of ["【材料引用】见附件", "【材料指纹】", '{"schema":"other"}', "{ \"a\": 1 }"]) {
    assert.equal(stripMaterialMarkers(text), text);
  }
});

test("the text and its markers can be taken apart and put together again", () => {
  const { text, markers } = splitMaterialMarkers(STORED);
  assert.equal(text, TEXT);
  assert.deepEqual(markers.split("\n"), [FINGERPRINT, "【材料引用】mat_1", CITATION]);
  assert.deepEqual(splitMaterialMarkers(TEXT), { text: TEXT, markers: "" });
});

test("the model reads the experience text without the markers", async () => {
  const detail = experience(STORED);
  const reader = {
    searchExperiences: async () => ({ items: [detail], nextCursor: null }),
    getExperience: async () => detail,
  };
  const read = await createGetExperienceTool(reader).execute("1", { experienceId: "exp-1" });
  const found = await createSearchExperiencesTool(reader).execute("2", {});
  const seen = [read, found].map((result) => (result.content[0] as { text: string }).text);
  assert.equal((JSON.parse(seen[0]!) as ExperienceDetail).currentRevision?.content, TEXT);
  assert.equal((JSON.parse(seen[1]!) as { items: Array<{ currentContent: string }> }).items[0]?.currentContent, TEXT);
  for (const text of seen) assert.doesNotMatch(text, /材料指纹|材料引用|owner-1/u);
});

// The model never sees the markers, so its rewrite of the text cannot carry them.
test("a rewrite by the assistant keeps the markers, and a user's text is stored as given", () => {
  const entity = { entityId: "exp-1", payload: {} } as unknown as LocalEntity;
  const rewrite = (revisionSource: "app_generated" | "manual") => buildExperienceUpdate(
    entity, experience(STORED), { content: "主导支付网关重构。", revisionSource }, "rev-2", "2026-02-01T00:00:00.000Z",
  ).writePayload.content;
  assert.equal(rewrite("app_generated"), `主导支付网关重构。\n\n${splitMaterialMarkers(STORED).markers}`);
  assert.equal(rewrite("manual"), "主导支付网关重构。");
});

test("the approval card shows the text only", () => {
  const next = { ...experience(STORED), content: STORED, resumeSectionKey: "skills", category: "other" };
  const draft = createExperienceMaintenanceApprovalDraft([
    { id: "p", kind: "update", experienceId: "exp-1", current: null, next } as unknown as ExperienceWriteProposal,
  ]);
  const fields = Object.fromEntries(draft.preview.items![0]!.fields!.map((field) => [field.label, field.value]));
  assert.equal(fields["正文"], TEXT);
  assert.equal(fields["类别"], "专业技能");
});

test("searching the library does not find an experience by a marker the user cannot see", () => {
  const found = (query: string) => filterExperienceCatalog([experience(STORED)], { query, category: "", tags: [] }).length;
  assert.equal(found("支付网关"), 1);
  assert.equal(found("材料指纹"), 0);
  assert.equal(experienceMatchContext(experience(STORED), "schema"), null);
});
