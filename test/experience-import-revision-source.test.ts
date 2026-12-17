import assert from "node:assert/strict";
import test from "node:test";

import { createExperienceImportExecutor } from "../src/actions/experience-import-executor.js";
import type { ExperienceCreateInput, ExperienceDetail } from "../src/api/types.js";
import type { ActionExecutionContext } from "../src/approvals/executor-registry.js";
import { buildLocalExperience } from "../src/desktop/main/experience-library/experience-sync-mapping.js";
import { ExperienceImportProposalStore } from "../src/import/proposal-store.js";

test("approved import records its revision as an import, not a manual edit", async () => {
  const store = new ExperienceImportProposalStore();
  const proposal = store.create("file", [{ category: "work", title: "A", content: "导入正文" }], [], "简历.pdf");
  const inputs: ExperienceCreateInput[] = [];
  const executor = createExperienceImportExecutor({
    createExperience: async (input: ExperienceCreateInput) => {
      inputs.push(input);
      return { id: "exp-1", title: input.title } as ExperienceDetail;
    },
  }, store);
  await executor.execute({
    payload: { proposalId: proposal.id }, decision: { type: "accept" },
  } as unknown as ActionExecutionContext);
  assert.equal(inputs.length, 1);
  assert.equal(inputs[0]!.revisionSource, "import");
  const local = buildLocalExperience("exp-1", "rev-1", inputs[0]!, "2026-12-17T00:00:00Z");
  assert.equal((local.currentRevision as { source: string }).source, "import");
});
