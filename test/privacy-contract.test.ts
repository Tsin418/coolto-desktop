import assert from "node:assert/strict";
import test from "node:test";

import { BUNDLED_PRIVACY_POLICY } from "../src/privacy/policy.js";
import { PRIVACY_POLICY_VERSION } from "../src/privacy/types.js";

test("the policy version written into an export is the one Settings shows", () => {
  assert.equal(PRIVACY_POLICY_VERSION, "privacy-2026-12-23-v1");
  assert.equal(BUNDLED_PRIVACY_POLICY.policyVersion, PRIVACY_POLICY_VERSION);
});
