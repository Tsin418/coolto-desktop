import assert from "node:assert/strict";
import test from "node:test";

import { approvalAcceptSelection } from "../src/desktop/renderer/src/components/approval-selection.js";

test("approval card sends both lists even when every box is unticked", () => {
  assert.deepEqual(approvalAcceptSelection([], { fullName: "张三" }, []), {
    profileFields: [], candidateIds: [],
  });
});

test("approval card sends the ticked items with the edited profile values", () => {
  assert.deepEqual(approvalAcceptSelection(
    ["phone"], { fullName: "张三", phone: "13800000000" }, ["candidate-2"],
  ), {
    profileFields: [{ field: "phone", value: "13800000000" }],
    candidateIds: ["candidate-2"],
  });
});
