import assert from "node:assert/strict";
import test from "node:test";

import { clearLocalData } from "../src/desktop/main/clear-local-data.js";

test("clearing local data includes immutable user delivery files", async () => {
  const calls: string[] = [];
  await clearLocalData({
    conversations: { clearAll: async () => { calls.push("conversations"); } },
    resumeDrafts: { clearAll: async () => { calls.push("drafts"); } },
    agentHarness: { clearAll: async () => { calls.push("harness"); } },
    mailConnections: { clearAll: async () => { calls.push("mail"); } },
    calendar: { clearAll: async () => { calls.push("calendar"); } },
    managedResumeUploads: { clearAll: async () => { calls.push("managed-uploads"); } },
    deliveryResumeFiles: { clearAll: async () => { calls.push("delivery-files"); } },
    applyDrafts: { clearAll: async () => { calls.push("apply-drafts"); } },
    selectedFiles: { clear: () => { calls.push("attachments"); } },
    syncStore: { purgeLocal: () => { calls.push("sync"); } },
  } as never);

  assert.deepEqual(calls, [
    "conversations",
    "drafts",
    "harness",
    "mail",
    "calendar",
    "managed-uploads",
    "delivery-files",
    "apply-drafts",
    "attachments",
    "sync",
  ]);
});

test("clearing local data clears the material host first and keeps going past failures", async () => {
  const calls: string[] = [];
  const failing = (name: string) => async () => { calls.push(name); throw new Error(`${name} locked`); };
  await assert.rejects(clearLocalData({
    material: { host: { clearLocalData: async () => { calls.push("materials"); } } },
    conversations: { clearAll: failing("conversations") },
    resumeDrafts: { clearAll: async () => { calls.push("drafts"); } },
    agentHarness: { clearAll: failing("harness") },
    mailConnections: { clearAll: async () => { calls.push("mail"); } },
    calendar: { clearAll: async () => { calls.push("calendar"); } },
    managedResumeUploads: { clearAll: async () => { calls.push("managed-uploads"); } },
    deliveryResumeFiles: { clearAll: async () => { calls.push("delivery-files"); } },
    applyDrafts: { clearAll: async () => { calls.push("apply-drafts"); } },
    selectedFiles: { clear: () => { calls.push("attachments"); } },
    syncStore: { purgeLocal: () => { calls.push("sync"); } },
  } as never), (error: unknown) => error instanceof AggregateError && error.errors.length === 2);
  assert.deepEqual(calls, [
    "materials", "conversations", "drafts", "harness", "mail", "calendar",
    "managed-uploads", "delivery-files", "apply-drafts", "attachments", "sync",
  ]);
});
