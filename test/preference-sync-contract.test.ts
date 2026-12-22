import assert from "node:assert/strict";
import test from "node:test";

import { createPreferenceSnapshot, toPreferenceMutationPayload } from "../src/desktop/main/preference/preference-sync-mapping.js";

const preference = createPreferenceSnapshot("owner-1", "pref-1", {
  key: "resume.tone", value: "restrained", scope: { kind: "global" }, priority: 50,
}, "2026-01-01T00:00:00.000Z");

test("Preference mutations carry the business fields and nothing else", () => {
  const payload = toPreferenceMutationPayload(preference, "owner-1");
  assert.deepEqual(Object.keys(payload).sort(), [
    "conflictGroup", "key", "ownerId", "priority", "ruleVersion", "scope",
    "source", "sourceSuggestionHash", "status", "value", "version",
  ]);
  assert.equal("id" in payload, false);
  assert.equal("entityVersion" in payload, false);
  assert.equal("contentHash" in payload, false);
  assert.equal(payload.ownerId, "owner-1");
});
