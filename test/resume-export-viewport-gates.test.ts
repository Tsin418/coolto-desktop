import assert from "node:assert/strict";
import test from "node:test";

import { ResumePdfExportService } from "../src/desktop/main/resume-pdf-export-service.js";
import { RESUME_LAYOUT_TOLERANCE_PX } from "../src/resume/compiler-types.js";
import { ResumePdfExportError } from "../src/resume/export/errors.js";
import type { ResumePdfExportApprovalPayload } from "../src/resume/export/types.js";
import { sha256, stableStringify } from "../src/resume/stable-snapshot.js";
import {
  assertRevisionDeliveryPayloadCurrent,
  createRevisionDeliveryManifest,
} from "../src/resume/workspace/revision-delivery-contract.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";

const STALE = /Resume delivery is stale/u;

async function setup(devicePixelRatio = 1.25) {
  const { ready } = await createReadySaveFixture();
  const fresh = structuredClone(ready.compileResult);
  fresh.observedAt = "2026-12-10T08:00:00.000Z";
  fresh.viewport = { widthPx: 1536, heightPx: 864, devicePixelRatio };
  const payload: ResumePdfExportApprovalPayload = {
    proposalId: "pdf-gates", source: "candidate", title: "resume",
    candidateId: ready.candidateId, candidateRevision: ready.revision,
    suggestedFilename: "resume.pdf",
    structureHash: sha256(stableStringify(ready.structure)),
    structure: structuredClone(ready.structure),
    compileResult: structuredClone(ready.compileResult),
    deliveryManifest: createRevisionDeliveryManifest(ready, "pdf"),
  };
  const calls: string[] = [];
  const service = new ResumePdfExportService(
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
  return { ready, fresh, payload, calls, service };
}

function layoutFailed(error: unknown): boolean {
  return error instanceof ResumePdfExportError && error.code === "resume_pdf_layout_failed";
}

test("changed content or structure is still rejected as stale, before the save dialog opens", async () => {
  const content = await setup();
  content.payload.structure.sections[0]!.items[0]!.title = "changed";
  content.payload.structureHash = sha256(stableStringify(content.payload.structure));
  await assert.rejects(content.service.exportPdf(content.payload), STALE);
  assert.deepEqual(content.calls, []);

  const revision = await setup();
  revision.payload.candidateRevision = revision.ready.revision + 1;
  await assert.rejects(revision.service.exportPdf(revision.payload), STALE);
  assert.deepEqual(revision.calls, []);

  const observed = await setup();
  observed.payload.compileResult.usedHeightPx += 1;
  await assert.rejects(observed.service.exportPdf(observed.payload), STALE);
  assert.deepEqual(observed.calls, []);
});

test("the payload contract still rejects a changed structure re-measured at a new DPR", async () => {
  const { ready, fresh, payload } = await setup(1.5);
  const structure = structuredClone(ready.structure);
  structure.sections[0]!.items[0]!.title = "changed";
  assert.throws(() => assertRevisionDeliveryPayloadCurrent({
    manifest: payload.deliveryManifest!, candidateId: ready.candidateId,
    candidateRevision: ready.revision, structure,
    observedCompileResult: ready.compileResult, currentCompileResult: fresh,
  }), STALE);
});

test("on the same display, any measurement change is still stale exactly as before", async () => {
  const { ready, fresh, payload, calls, service } = await setup();
  fresh.viewport = { ...ready.compileResult.viewport };
  fresh.usedHeightPx -= 0.0156;
  await assert.rejects(service.exportPdf(payload), STALE);
  assert.equal(calls.some((call) => call.startsWith("write:")), false);
});

test("a fresh measurement of a different bullet set is stale even at a new DPR", async () => {
  const { fresh, payload, calls, service } = await setup();
  fresh.bullets = fresh.bullets.slice(1);
  await assert.rejects(service.exportPdf(payload), STALE);
  assert.equal(calls.some((call) => call.startsWith("write:")), false);
});

test("a fresh measurement that fails the one-page gate is rejected as a layout failure", async () => {
  const pages = await setup();
  pages.fresh.pageCount = 2;
  pages.fresh.overflowPx = 18;
  await assert.rejects(pages.service.exportPdf(pages.payload), layoutFailed);
  assert.deepEqual(pages.calls, ["dialog", "compile"]);

  const flagged = await setup();
  flagged.fresh.violations = [{ code: "page_overfilled", message: "too full" }];
  await assert.rejects(flagged.service.exportPdf(flagged.payload), layoutFailed);
  assert.deepEqual(flagged.calls, ["dialog", "compile"]);

  const unqualified = await setup();
  unqualified.fresh.qualified = false;
  unqualified.fresh.violations = [{ code: "multiple_pages", message: "2 pages" }];
  await assert.rejects(unqualified.service.exportPdf(unqualified.payload), layoutFailed);
  assert.deepEqual(unqualified.calls, ["dialog", "compile"]);
});

test("the overflow tolerance is unchanged: at the limit exports, beyond it is rejected", async () => {
  const atLimit = await setup(1.5);
  atLimit.fresh.overflowPx = RESUME_LAYOUT_TOLERANCE_PX;
  const result = await atLimit.service.exportPdf(atLimit.payload);
  assert.equal(result.status, "exported");

  const beyond = await setup(1.5);
  beyond.fresh.overflowPx = RESUME_LAYOUT_TOLERANCE_PX + 0.0001;
  await assert.rejects(beyond.service.exportPdf(beyond.payload), layoutFailed);
  assert.equal(beyond.calls.some((call) => call.startsWith("write:")), false);
});

test("fonts that failed to load at export time are rejected", async () => {
  const { fresh, payload, calls, service } = await setup(2);
  fresh.fontsReady = false;
  await assert.rejects(service.exportPdf(payload), layoutFailed);
  assert.equal(calls.some((call) => call.startsWith("write:")), false);
});

test("a template or profile change during export is still rejected", async () => {
  const { fresh, payload, service } = await setup();
  fresh.profileHash = "sha256:other";
  await assert.rejects(service.exportPdf(payload), layoutFailed);
});
