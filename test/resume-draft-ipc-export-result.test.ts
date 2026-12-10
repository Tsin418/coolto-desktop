import assert from "node:assert/strict";
import test from "node:test";

import { registerResumeDraftIpc } from
  "../src/desktop/main/resume-drafts/resume-draft-ipc.js";
import { createLocalResumeDraft } from "../src/resume/draft/projection.js";
import type { ResumePdfExportResult } from "../src/resume/export/types.js";
import { createRevisionDeliveryManifest } from
  "../src/resume/workspace/revision-delivery-contract.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";

const ABSOLUTE_PATH = process.platform === "win32"
  ? "C:\\Users\\someone\\Documents\\简历\\resume.pdf"
  : "/Users/someone/Documents/简历/resume.pdf";

async function exportThroughIpc(result: ResumePdfExportResult): Promise<unknown> {
  const { ready } = await createReadySaveFixture();
  const draft = createLocalResumeDraft({
    ownerId: "user-1",
    conversationId: "conversation-1",
    workspace: ready,
    artifactId: "11111111-1111-4111-8111-111111111111",
  });
  const handlers = new Map<string, (...args: unknown[]) => Promise<unknown>>();
  const ipcMain = {
    handle: (channel: string, handler: (...args: unknown[]) => Promise<unknown>) =>
      handlers.set(channel, handler),
  };
  const services = {
    resumeDrafts: {
      get: async () => structuredClone(draft),
      withArtifactOperationLock: (_id: string, task: () => Promise<unknown>) => task(),
    },
    resumePdfExports: { exportPdf: async () => structuredClone(result) },
  };
  registerResumeDraftIpc(ipcMain as never, async () => services as never);
  return handlers.get("resume-drafts:export-pdf")!({}, {
    artifactId: draft.artifactId,
    expectedRevision: ready.revision,
    deliveryManifest: createRevisionDeliveryManifest(ready, "preview"),
  });
}

test("the export result sent to the renderer carries the file name, not the path", async () => {
  const sent = await exportThroughIpc({
    status: "exported",
    filePath: ABSOLUTE_PATH,
    filename: "resume.pdf",
    bytes: 1234,
    sha256: "a".repeat(64),
    pageCount: 1,
    embeddedFontNames: ["NotoSansSC"],
  });

  assert.deepEqual(sent, {
    status: "exported",
    filename: "resume.pdf",
    bytes: 1234,
    sha256: "a".repeat(64),
    pageCount: 1,
    embeddedFontNames: ["NotoSansSC"],
  });
  assert.equal(JSON.stringify(sent).includes("someone"), false);
});

test("a cancelled export is passed through unchanged", async () => {
  assert.deepEqual(await exportThroughIpc({ status: "cancelled" }), { status: "cancelled" });
});
