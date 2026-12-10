import assert from "node:assert/strict";
import test from "node:test";

import type { ExperienceDetail, ExperienceReader } from "../src/api/types.js";
import type { DelegationGrantV1 } from "../src/agent-task/grant-types.js";
import { validateBriefSourceRefs } from
  "../src/desktop/main/agent-task/ai-native-brief-source-policy.js";
import type { ApplicationRecord } from "../src/tracker/types.js";

const application = { jdId: "jd-1", resumeId: "resume-1" } as ApplicationRecord;
const grant = { allowedActions: [], allowedDomains: [] } as unknown as DelegationGrantV1;

function detail(id: string, overrides: Partial<ExperienceDetail>): ExperienceDetail {
  return {
    id, category: "work", title: id, organization: null, role: null, location: null,
    startDate: null, endDate: null, tags: [], status: "active", currentRevisionId: "rev-1",
    createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z",
    entityVersion: 1, deletedAt: null, syncStatus: "clean", revisions: [], ...overrides,
  };
}

const experiences: Record<string, ExperienceDetail> = {
  clean: detail("clean", {}),
  pending: detail("pending", { syncStatus: "pending" }),
  archived: detail("archived", { status: "archived" }),
  failed: detail("failed", { syncStatus: "failed" }),
  conflict: detail("conflict", { syncStatus: "conflict" }),
  deleted: detail("deleted", { deletedAt: "2026-12-02T00:00:00Z" }),
};

const reader = {
  getExperience: async (id: string) => {
    const found = experiences[id];
    if (!found) throw new Error(`经历 ${id} 不存在`);
    return found;
  },
} as unknown as ExperienceReader;

function validate(ref: string) {
  return validateBriefSourceRefs(application, [{ sourceRefs: [ref] }], grant, reader);
}

test("interview brief sources reject experiences that are not usable evidence", async () => {
  for (const id of ["archived", "failed", "conflict", "deleted"]) {
    await assert.rejects(
      validate(`experience:${id}`),
      new RegExp(`Experience ${id} cannot be used as evidence: (archived|failed|conflict|deleted)`, "u"),
      id,
    );
  }
});

test("interview brief sources still accept active clean and pending experiences", async () => {
  await validate("experience:clean");
  await validate("experience:pending");
  await validateBriefSourceRefs(
    application,
    [{ sourceRefs: ["jd:jd-1", "experience:clean"] }, { sourceRefs: ["resume:resume-1"] }],
    grant,
    reader,
  );
});
