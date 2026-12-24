import assert from "node:assert/strict";
import test from "node:test";

import type { MaterialHostPort } from "../src/material/material-host-contract.js";
import { createMaterialToolAdapter } from "../src/material/material-tool-adapter.js";

const SECRET = "身份证号 440300199901010000，绩点 3.92";

/** What the library gives for one material: the same view its own page shows, with the whole text. */
const view = {
  materialId: "mat-1", title: "成绩单.pdf", status: "needs_confirmation", needsUserConfirmation: true,
  previewText: SECRET, previewTruncated: false, text: SECRET, relationCount: 2,
};

const host = { materialTools: {
  list: async () => [view], get: async () => view, prepareRelation: async () => ({}), prepareDelete: async () => ({}),
  confirmOcr: async () => view,
} } as unknown as MaterialHostPort;

for (const name of ["list_materials", "get_material", "confirm_material_ocr"]) {
  test(`${name} never hands the text of a material to the model`, async () => {
    const tool = createMaterialToolAdapter(host).find((item) => item.name === name)!;
    const result = JSON.stringify(await tool.execute("call", { materialId: "mat-1" }));
    assert.doesNotMatch(result, /440300|3\.92/u);
    // What the material is stays known: its name and what is linked to it.
    assert.match(result, /成绩单\.pdf/u);
    assert.match(result, /relationCount/u);
  });
}
