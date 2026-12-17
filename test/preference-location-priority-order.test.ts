import assert from "node:assert/strict";
import test from "node:test";

import { createPreferenceSnapshot, toPreference } from "../src/desktop/main/preference/preference-sync-mapping.js";
import { normalizePreferenceValue } from "../src/preference/key-registry.js";
import { preferenceValueHash } from "../src/preference/normalizer.js";

const NOW = "2026-01-01T00:00:00.000Z";

test("job_search.location_priority keeps the user's priority order", () => {
  const ordered = ["深圳", "上海", "北京"];
  assert.deepEqual(normalizePreferenceValue("job_search.location_priority", ordered), ordered);
  const saved = createPreferenceSnapshot("owner-1", "pref-1", {
    key: "job_search.location_priority", value: ordered, scope: { kind: "global" }, priority: 50,
  }, NOW);
  assert.deepEqual(saved.value, ordered);
  assert.notEqual(
    preferenceValueHash(ordered, "job_search.location_priority"),
    preferenceValueHash(["北京", "上海", "深圳"], "job_search.location_priority"),
  );
});

test("resume.avoid_terms stays an unordered set", () => {
  assert.deepEqual(normalizePreferenceValue("resume.avoid_terms", ["夸大", "inflated"]), ["inflated", "夸大"]);
  assert.equal(
    preferenceValueHash(["夸大", "inflated"], "resume.avoid_terms"),
    preferenceValueHash(["inflated", "夸大"], "resume.avoid_terms"),
  );
});

test("a location preference stored by an earlier build still loads", () => {
  // Exact local payload written before this fix (value was sorted on save).
  const stored = {
    version: 1, id: "pref-loc", ownerId: "owner-1", entityVersion: 1,
    key: "job_search.location_priority", value: ["上海", "北京", "深圳"], scope: { kind: "global" },
    priority: 50, conflictGroup: "job_search.location_priority", source: "explicit_user",
    sourceSuggestionHash: null, status: "active", ruleVersion: "job-location-v1",
    confirmedAt: NOW, createdAt: NOW, updatedAt: NOW, deletedAt: null,
    contentHash: "4b175054e545158492452869f6763ed18eaec35d38fd893ef352c69fd71e0821",
  };
  const loaded = toPreference({
    entityType: "user_preference", entityId: "pref-loc", entityVersion: 1, localVersion: 1,
    syncStatus: "clean", operation: "upsert", changedAt: NOW, payload: stored,
  }, "owner-1");
  assert.deepEqual(loaded.value, ["上海", "北京", "深圳"]);
  assert.equal(loaded.contentHash, stored.contentHash);
});
