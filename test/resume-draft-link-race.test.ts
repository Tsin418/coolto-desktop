import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { ResumeDraftFileRepository } from "../src/desktop/main/resume-drafts/draft-file-repository.js";
import { ResumeDraftService } from "../src/desktop/main/resume-drafts/resume-draft-service.js";

const codec = {
  encode: (value: string) => new TextEncoder().encode(value),
  decode: (value: Uint8Array) => new TextDecoder().decode(value),
};

function workspace(revision: number, text: string) {
  return {
    revision, candidateId: "candidate", status: "draft", bindings: [], compileResult: {},
    structure: { sections: [{ items: [{ bullets: [{ id: "b1", text }] }] }] },
  } as never;
}

test("linking a conversation never overwrites an AI change proposed meanwhile", async () => {
  const directory = await mkdtemp(join(tmpdir(), "coolto-draft-link-"));
  try {
    const repository = new ResumeDraftFileRepository("owner", directory, codec);
    const artifactId = randomUUID();
    const now = new Date().toISOString();
    await repository.save({
      schemaVersion: "local-resume-draft-v1", artifactId, ownerId: "owner",
      conversationIds: ["conversation-1"], title: "Resume", createdAt: now, updatedAt: now,
      workspace: workspace(1, "old"), checkpoints: [], pendingChange: null, cloudLink: null,
    } as never);
    // Holds the link's read open, the window in which the agent proposes its change.
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let held = false;
    const slow = new Proxy(repository, {
      get(target, property) {
        if (property === "get") {
          return async (id: string) => {
            const draft = await target.get(id);
            if (!held) { held = true; await gate; }
            return draft;
          };
        }
        const value = Reflect.get(target, property);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
    const links = new ResumeDraftService("owner", slow);
    const agent = new ResumeDraftService("owner", repository);

    const linking = links.linkConversation(artifactId, "conversation-2");
    await new Promise((resolve) => setTimeout(resolve, 20));
    const proposing = agent.withArtifactOperationLock(artifactId, () => agent.proposeChange({
      artifactId, base: workspace(1, "old"), proposed: workspace(2, "AI rewrite"), summary: "AI 修改",
    }));
    await new Promise((resolve) => setTimeout(resolve, 50));
    release();
    await Promise.all([linking, proposing]);

    const final = await repository.get(artifactId);
    assert.equal(final.pendingChange?.summary, "AI 修改");
    assert.equal(final.workspace.revision, 2);
    assert.deepEqual(final.conversationIds, ["conversation-1", "conversation-2"]);
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 5 });
  }
});
