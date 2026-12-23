import assert from "node:assert/strict";
import test from "node:test";

import { projectResumeSourceSnapshot } from "../src/resume/source-projection.js";
import {
  FixtureResumeCompiler,
  createBinding,
  createWorkspaceSnapshotBuilder,
} from "./support/resume-workspace-fixture.js";
import { ResumeCandidatePreparer } from "../src/resume/workspace/candidate-preparer.js";
import { ResumeCandidatePatcher } from "../src/resume/workspace/candidate-patcher.js";
import { ResumeWorkspaceStore } from "../src/resume/workspace/workspace-store.js";
import { STANDARD_RESUME_TEMPLATE_SNAPSHOT } from "../src/resume/template-contract.js";

const prepareInput = {
  jdId: "jd-1",
  experienceIds: ["edu-1", "work-1"],
  language: "zh-CN" as const,
};

test("snapshot projection slims candidates and caps JD raw text", async () => {
  const { builder } = createServices();
  const snapshot = await builder.build({
    jdId: "jd-1",
    experienceIds: ["edu-1", "work-1"],
    template: STANDARD_RESUME_TEMPLATE_SNAPSHOT,
  });
  const withLongJd = {
    ...snapshot,
    jd: { ...snapshot.jd, rawText: "岗位要求描述。".repeat(300) },
  } as typeof snapshot;

  const projection = projectResumeSourceSnapshot(withLongJd) as {
    availableEvidence: Array<Record<string, unknown>>;
    jd: { rawText: string };
  };
  assert.deepEqual(Object.keys(projection.availableEvidence[0] ?? {}).sort(), [
    "evidenceId",
    "matchedRequirementIds",
    "sourceQuote",
  ]);
  assert.equal(
    [...projection.jd.rawText].slice(0, 800).join(""),
    "岗位要求描述。".repeat(300).slice(0, 800),
  );
  assert.match(projection.jd.rawText, /原文已截断/);
});

function createServices() {
  const builder = createWorkspaceSnapshotBuilder();
  const compiler = new FixtureResumeCompiler();
  const store = new ResumeWorkspaceStore();
  const preparer = new ResumeCandidatePreparer(builder, compiler, store, {
    createCandidateId: () => "candidate-test",
  });
  return {
    builder,
    compiler,
    store,
    preparer,
    patcher: new ResumeCandidatePatcher(compiler, store),
  };
}
