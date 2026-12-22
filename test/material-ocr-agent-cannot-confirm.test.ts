import assert from "node:assert/strict";
import test from "node:test";

import type { MaterialHostPort } from "../src/material/material-host-contract.js";
import { createMaterialToolAdapter } from "../src/material/material-tool-adapter.js";

function harness(view: Record<string, unknown> | undefined) {
  const confirmed: string[] = [];
  const host = { materialTools: {
    list: async () => [], get: async () => view, prepareRelation: async () => ({}), prepareDelete: async () => ({}),
    confirmOcr: async (materialId: string) => { confirmed.push(materialId); return view; },
  } } as unknown as MaterialHostPort;
  const tool = createMaterialToolAdapter(host).find((item) => item.name === "confirm_material_ocr")!;
  const run = async (params: Record<string, unknown>) => (await tool.execute("call", params)).details as {
    status: string; message: string; errorCode: string | null; data: { material?: { previewText: unknown } } };
  return { confirmed, run };
}

test("the Agent cannot confirm or rewrite low-confidence OCR text without the user", async () => {
  const value = harness({ materialId: "mat-1", title: "扫描件", status: "needs_confirmation",
    needsUserConfirmation: true, previewText: "正文", previewTruncated: false });
  const result = await value.run({ materialId: "mat-1", correctedText: "带领 40 人团队" });
  assert.deepEqual(value.confirmed, []);
  assert.equal(result.status, "needs_user");
  assert.match(result.message, /确认 OCR 结果/u);
  assert.equal(result.data.material?.previewText, null);
});

test("a material with nothing to confirm says so instead of claiming success", async () => {
  const ready = harness({ materialId: "mat-1", status: "ready", needsUserConfirmation: false });
  const result = await ready.run({ materialId: "mat-1" });
  assert.equal(result.status, "blocked");
  assert.match(result.message, /不需要确认/u);
  await assert.rejects(harness(undefined).run({ materialId: "missing" }), /不存在/u);
});
