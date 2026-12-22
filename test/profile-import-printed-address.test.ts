import assert from "node:assert/strict";
import test from "node:test";

import { normalizeProfileImport } from "../src/profile/import-normalizer.js";

const empty = { fullName: null, phone: null, contactEmail: null, location: null, linkedinUrl: null, githubUrl: null, personalWebsite: null };
const read = (input: Parameters<typeof normalizeProfileImport>[1]) =>
  Object.fromEntries(normalizeProfileImport(empty, input).map(({ field, proposedValue }) => [field, proposedValue]));

// Resumes print "github.com/name" without https://, and that refused the whole import.
test("a web address is taken as the resume prints it", () => {
  assert.deepEqual(read({ githubUrl: { value: "github.com/rowan-ellery" }, linkedinUrl: { value: "https://linkedin.com/in/rowan" }, phone: { value: "+44 20 7946 0000" } }),
    { phone: "+44 20 7946 0000", linkedinUrl: "https://linkedin.com/in/rowan", githubUrl: "https://github.com/rowan-ellery" });
  assert.throws(() => read({ githubUrl: { value: "rowan ellery" } }), /完整 https/u);
  assert.throws(() => read({ personalWebsite: { value: "javascript:alert(1)" } }), /完整 https/u);
});
