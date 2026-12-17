import assert from "node:assert/strict";
import test from "node:test";

import type { AgentTool } from "@earendil-works/pi-agent-core";

import { createMaterialToolAdapter } from "../src/material/material-tool-adapter.js";
import type { MaterialHostPort } from "../src/material/material-host-contract.js";
import {
  applyToolCapabilities,
  requireToolCapability,
} from "../src/tools/tool-capabilities.js";

const host = {
  materialTools: {
    list: async () => [],
    get: async () => undefined,
    prepareRelation: async () => ({}),
    prepareDelete: async () => ({}),
    confirmOcr: async () => { throw new Error("unused"); },
  },
} as unknown as MaterialHostPort;

const MATERIAL_WRITES = [
  "confirm_material_ocr", "prepare_material_relation", "prepare_material_delete",
];

test("material write tools keep their declared capability after wrapping", () => {
  const adapted = createMaterialToolAdapter(host);
  const wrapped = applyToolCapabilities(adapted);
  for (const name of MATERIAL_WRITES) {
    const declared = adapted.find((tool) => tool.name === name)!.capability;
    const tool = wrapped.find((item) => item.name === name)!;
    assert.deepEqual(requireToolCapability(tool), declared, name);
    assert.equal(tool.capability.sideEffect, "reversible", name);
    assert.equal(tool.capability.risk, "R1", name);
    assert.equal(tool.capability.unattendedAllowed, false, name);
    assert.equal(tool.executionMode, "sequential", name);
  }
});

test("material read tools keep their declared local scope", () => {
  const wrapped = applyToolCapabilities(createMaterialToolAdapter(host));
  for (const name of ["list_materials", "get_material"]) {
    const tool = wrapped.find((item) => item.name === name)!;
    assert.deepEqual(tool.capability.requiredScopes, ["material:local"], name);
    assert.equal(tool.capability.sideEffect, "read", name);
    assert.equal(tool.executionMode, "parallel", name);
  }
});

test("wrapping does not share the declared capability object", () => {
  const adapted = createMaterialToolAdapter(host);
  const original = adapted.find((tool) => tool.name === "confirm_material_ocr")!;
  const wrapped = applyToolCapabilities(adapted)
    .find((tool) => tool.name === "confirm_material_ocr")!;
  wrapped.capability.requiredScopes.push("mutated");
  assert.deepEqual(original.capability.requiredScopes, ["material:local"]);
});

test("tools without a declared capability still use the host fallback", () => {
  const plain = (name: string, executionMode?: "sequential"): AgentTool => ({
    name, label: name, description: "", parameters: {} as never,
    ...(executionMode ? { executionMode } : {}),
    execute: async () => ({ content: [], details: {} }),
  });
  const [read, write] = applyToolCapabilities([
    plain("custom_reader"), plain("custom_writer", "sequential"),
  ]);
  assert.equal(read!.capability.sideEffect, "read");
  assert.deepEqual(read!.capability.requiredScopes, ["app.tool.custom_reader"]);
  assert.equal(write!.capability.sideEffect, "reversible");
  assert.equal(write!.capability.unattendedAllowed, false);
});
