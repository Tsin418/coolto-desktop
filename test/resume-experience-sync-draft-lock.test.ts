import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { ResumeDraftFileRepository } from "../src/desktop/main/resume-drafts/draft-file-repository.js";
import { ResumeDraftService } from "../src/desktop/main/resume-drafts/resume-draft-service.js";
import { createResumeExperienceSyncExecutor } from "../src/resume/material/experience-sync-executor.js";
import type { ResumeDraftCodec } from "../src/resume/draft/types.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";

// Accepting the experience-sync approval records its state on the draft. That read-modify-
// write must hold the artifact lock, or it drops a checkpoint (or cloud/conversation link)
// written at the same revision while it was reading.
const codec: ResumeDraftCodec = {
  encode: (value) => new TextEncoder().encode(value),
  decode: (value) => new TextDecoder().decode(value),
};

test("experience-sync approval never drops a checkpoint written meanwhile", async () => {
  const directory = await mkdtemp(join(tmpdir(), "coolto-experience-sync-lock-"));
  try {
    const repository = new ResumeDraftFileRepository("user-1", directory, codec);
    const agent = new ResumeDraftService("user-1", repository);
    const { ready } = await createReadySaveFixture();
    const created = await agent.syncWorkspace({ conversationId: "c1", workspace: ready });
    const artifactId = created.draft.artifactId;
    // Holds the executor's draft read open: the window in which another write lands.
    const release = Promise.withResolvers<void>();
    let held = false;
    const slow = new Proxy(repository, {
      get(target, property) {
        if (property === "get") {
          return async (id: string) => {
            const draft = await target.get(id);
            if (!held) { held = true; await release.promise; }
            return draft;
          };
        }
        const value = Reflect.get(target, property);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    const executor = createResumeExperienceSyncExecutor(
      { prepareUpdate: async () => { throw new Error("unused"); }, execute: () => ({}), discard: () => undefined },
      new ResumeDraftService("user-1", slow),
    );

    const accepting = executor.execute({
      payload: { proposalIds: ["proposal-1"], artifactId, evidenceFingerprint: "fingerprint-1" },
    } as never);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const checkpointing = agent.withArtifactOperationLock(
      artifactId, () => agent.checkpoint(artifactId, "manual_edit", "手动修改"),
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    release.resolve();
    await Promise.all([accepting, checkpointing]);

    const final = await repository.get(artifactId);
    assert.equal(final.experienceSync?.status, "accepted");
    assert.equal(final.checkpoints.at(-1)?.label, "手动修改", "checkpoint written meanwhile was lost");
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 5 });
  }
});
