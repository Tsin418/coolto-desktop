import assert from "node:assert/strict";
import test from "node:test";

import { buildLocalBusinessSnapshot } from "../src/desktop/main/privacy/local-business-export-snapshot.js";
import type { LocalEntity } from "../src/desktop/main/sync/local-sync-types.js";
import { buildExportPackage } from "../src/privacy/export-package.js";
import { buildExportAad } from "../src/privacy/export-canonical.js";
import { decryptExportPayload } from "../src/privacy/export-crypto.js";
import type { SyncEntityType } from "../src/sync/types.js";

const OWNER = "8a5b7c1e-0000-4000-8000-000000000001";
const PASSPHRASE = "export passphrase for a test";

function entity(entityType: SyncEntityType, entityId: string, payload: Record<string, unknown>): LocalEntity {
  return { entityType, entityId, payload, operation: "upsert", version: 1 } as unknown as LocalEntity;
}

// Everything the user typed into Coolto besides the four main asset kinds was left out of
// "export the data on this computer", with nothing in the file or the dialog saying so.
const RECORDS = [
  entity("application", "app-1", {
    id: "app-1", companyName: "Acme", contact: "Recruiter Wang", referralCode: "REF-77",
    offer: { salary: 30000, city: "Hangzhou", note: "Sign-on bonus" },
  }),
  entity("application_status_event", "event-1", { id: "event-1", applicationId: "app-1", toStatus: "applied" }),
  entity("interview_round", "round-1", { id: "round-1", applicationId: "app-1", title: "First round" }),
  entity("application_note", "note-1", { id: "note-1", applicationId: "app-1", content: "Ask about the team" }),
  entity("reminder", "reminder-1", { id: "reminder-1", applicationId: "app-1", title: "Follow up" }),
  entity("user_preference", "pref-1", { id: "pref-1", ownerId: OWNER, key: "city", value: "Shanghai" }),
  entity("user_profile", OWNER, { ownerId: OWNER, fullName: "Test Person" }),
];

test("an export holds interviews, notes, reminders, history, profile and preferences", async () => {
  const snapshot = buildLocalBusinessSnapshot({
    source: { listEntities: (type) => RECORDS.filter((item) => item.entityType === type) },
    accountScopeDigest: "d".repeat(64),
  });
  const envelope = await buildExportPackage({
    snapshot, local: {}, mode: "offline_stale", passphrase: PASSPHRASE, snapshotEntriesLocalOnly: true,
    includeConversations: false, includeDrafts: false, includeTasks: false, includeFiles: false,
  });
  const { body, rootSha256 } = envelope.manifest;
  const aad = buildExportAad(envelope.format, envelope.exportId, envelope.scope, envelope.snapshot, body, rootSha256);
  const text = (await decryptExportPayload({ ...envelope.encryption, payload: envelope.payload }, PASSPHRASE, aad)).toString("utf8");
  for (const typed of ["applied", "First round", "Ask about the team", "Follow up", "Recruiter Wang", "REF-77", "Hangzhou", "Sign-on bonus", "Shanghai", "Test Person"]) {
    assert.ok(text.includes(typed), `missing from the export: ${typed}`);
  }
  assert.deepEqual(body.counts, {
    application: 1, application_note: 1, application_status_event: 1, experience: 0, interview_round: 1,
    jd: 0, reminder: 1, resume: 0, user_preference: 1, user_profile: 1,
  });
  // The profile row is stored under the owner id, which an export never names.
  assert.doesNotMatch(`${JSON.stringify(envelope)}${text}`, new RegExp(OWNER, "u"));
});
