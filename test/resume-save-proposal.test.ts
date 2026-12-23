import assert from "node:assert/strict";
import test from "node:test";

import { createReadySaveFixture } from "./support/resume-save-fixture.js";

test("ready workspace becomes an immutable save proposal with raw layout data", async () => {
  const { savePayload, ready } = await createReadySaveFixture();
  const payload = savePayload("产品经理简历");

  assert.equal(payload.structured.quality_status, "passed");
  assert.equal(payload.structured.layout_usage_ratio, 1);
  assert.equal(payload.evidenceBindings.length, 2);
  assert.equal(payload.observation.page_count, 1);
  assert.equal(payload.observation.fonts_ready, true);
  assert.equal(payload.observation.viewport.width_px, 1280);
  assert.equal(payload.observation.bullets.length, 2);
  assert.match(payload.observation.idempotency_key, /^resume-host-save-.+:layout$/);

  ready.structure.sections[0]!.heading = "mutated outside payload";
  assert.notEqual(payload.structured.sections[0]!.heading, "mutated outside payload");
});
