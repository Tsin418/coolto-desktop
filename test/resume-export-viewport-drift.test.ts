import assert from "node:assert/strict";
import test from "node:test";

import { registerResumeDraftIpc } from "../src/desktop/main/resume-drafts/resume-draft-ipc.js";
import { ResumePdfExportService } from "../src/desktop/main/resume-pdf-export-service.js";
import type { ResumeCompileResult } from "../src/resume/compiler-types.js";
import { createLocalResumeDraft } from "../src/resume/draft/projection.js";
import type { ResumePdfExportApprovalPayload } from "../src/resume/export/types.js";
import { sha256, stableStringify } from "../src/resume/stable-snapshot.js";
import {
  createRevisionDeliveryManifest,
  mechanicalCompileHash,
} from "../src/resume/workspace/revision-delivery-contract.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";

async function exportFixture() {
  const { ready } = await createReadySaveFixture();
  const payload: ResumePdfExportApprovalPayload = {
    proposalId: "pdf-viewport", source: "candidate", title: "resume",
    candidateId: ready.candidateId, candidateRevision: ready.revision,
    suggestedFilename: "resume.pdf",
    structureHash: sha256(stableStringify(ready.structure)),
    structure: structuredClone(ready.structure),
    compileResult: structuredClone(ready.compileResult),
    deliveryManifest: createRevisionDeliveryManifest(ready, "pdf"),
  };
  return { ready, payload };
}

/** The same revision measured again on another display: new DPR, window size and sub-pixel drift. */
function remeasured(
  stored: ResumeCompileResult,
  devicePixelRatio: number,
): ResumeCompileResult {
  const fresh = structuredClone(stored);
  fresh.observedAt = "2026-12-10T08:00:00.000Z";
  fresh.viewport = { widthPx: 1536, heightPx: 864, devicePixelRatio };
  fresh.usedHeightPx = stored.usedHeightPx - 0.0156;
  fresh.bullets = fresh.bullets.map((bullet) => ({
    ...bullet,
    lastLineWidthPx: bullet.lastLineWidthPx + 0.0313,
  }));
  return fresh;
}

function exportService(fresh: ResumeCompileResult, calls: string[]) {
  return new ResumePdfExportService(
    {
      compile: async () => fresh,
      compileForPdf: async () => {
        calls.push("compile");
        return { result: fresh, pdf: Buffer.from("%PDF-1.7") };
      },
    },
    { choosePath: async () => { calls.push("dialog"); return "/tmp/resume.pdf"; } },
    {
      verifyIntegrity: async () => {
        calls.push("verify");
        return { valid: true, pageCount: 1, embeddedFontNames: ["SimSun"] } as never;
      },
      writer: { write: async (filePath) => { calls.push(`write:${filePath}`); } },
    },
  );
}

for (const devicePixelRatio of [1.25, 1.5, 2]) {
  test(`unchanged qualified revision re-measured at DPR ${devicePixelRatio} still exports`, async () => {
    const { ready, payload } = await exportFixture();
    const calls: string[] = [];
    const fresh = remeasured(ready.compileResult, devicePixelRatio);
    assert.notEqual(mechanicalCompileHash(fresh), payload.deliveryManifest!.compileHash);

    const result = await exportService(fresh, calls).exportPdf(payload);

    assert.equal(result.status, "exported");
    assert.deepEqual(calls, ["dialog", "compile", "verify", "write:/tmp/resume.pdf"]);
  });
}

test("export IPC accepts a stored draft re-measured after the display scale changed", async () => {
  const { ready } = await createReadySaveFixture();
  const draft = createLocalResumeDraft({
    ownerId: "u", conversationId: "c", workspace: ready,
    artifactId: "33333333-3333-3333-3333-333333333333",
  });
  const fresh = remeasured(ready.compileResult, 1.25);
  const calls: string[] = [];
  const handlers = new Map<string, (event: unknown, input: unknown) => Promise<unknown>>();
  registerResumeDraftIpc(
    { handle: (channel: string, handler: never) => handlers.set(channel, handler) } as never,
    async () => ({
      resumeDrafts: {
        get: async () => structuredClone(draft),
        withArtifactOperationLock: (_id: string, task: () => unknown) => task(),
      },
      resumePdfExports: exportService(fresh, calls),
    }) as never,
  );

  const result = await handlers.get("resume-drafts:export-pdf")!({}, {
    artifactId: draft.artifactId,
    expectedRevision: ready.revision,
    deliveryManifest: createRevisionDeliveryManifest(ready, "preview"),
  });

  assert.equal((result as { status: string }).status, "exported");
  assert.deepEqual(calls, ["dialog", "compile", "verify", "write:/tmp/resume.pdf"]);
});

test("stored drafts keep the same frozen compile hash, so earlier manifests stay valid", async () => {
  const { ready } = await createReadySaveFixture();
  const { fixtureId: _fixtureId, observedAt: _observedAt, ...stored } = ready.compileResult;
  assert.equal(
    createRevisionDeliveryManifest(ready, "preview").compileHash,
    sha256(stableStringify(stored)),
  );
});
