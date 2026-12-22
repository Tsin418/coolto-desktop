import assert from "node:assert/strict";
import test from "node:test";

import { parsePrivacyExportOptions } from "../src/desktop/main/privacy/privacy-ipc.js";

const validExport = {
  includeConversations: false,
  includeDrafts: false,
  includeTasks: false,
  includeFiles: false,
  passphrase: "one-shot passphrase",
};

test("privacy IPC accepts only fresh plain export payloads", () => {
  const parsed = parsePrivacyExportOptions(validExport);
  assert.deepEqual(parsed, validExport);
  assert.notEqual(parsed, validExport);
  assert.throws(() => parsePrivacyExportOptions(null), /无效/u);
  assert.throws(() => parsePrivacyExportOptions([]), /无效/u);
  assert.throws(() => parsePrivacyExportOptions(Object.create(null)), /无效/u);
  const inherited = Object.create({ includeConversations: true });
  Object.assign(inherited, {
    includeDrafts: false,
    includeTasks: false,
    includeFiles: false,
    passphrase: "one-shot passphrase",
  });
  assert.throws(() => parsePrivacyExportOptions(inherited), /无效/u);
  assert.throws(() => parsePrivacyExportOptions({ ...validExport, token: "secret" }), /未支持字段/u);
  assert.throws(() => parsePrivacyExportOptions({ ...validExport, passphrase: "short" }), /无效/u);
});
