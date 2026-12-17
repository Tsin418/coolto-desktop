import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import {
  AgentHarnessStateRepository,
  MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import { InboxApplicationCandidateReader } from "../src/inbox-signals/inbox-application-candidate-reader.js";
import type { ApplicationUpdateInput, ApplicationRecord } from "../src/tracker/types.js";

// Real LocalSyncStore (SQLite + codec) with only the Electron surface stubbed: with
// network sync off, a local edit never changes an Application's entityVersion.
const userData = await mkdtemp(join(tmpdir(), "coolto-inbox-local-drift-"));
(globalThis as Record<string, unknown>).__inboxLocalDriftElectron = {
  app: { getPath: () => userData },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value, "utf8"),
    decryptString: (value: Buffer) => value.toString("utf8"),
  },
};
const stubUrl = `data:text/javascript,${encodeURIComponent(
  "const s = globalThis.__inboxLocalDriftElectron; export const app = s.app; export const safeStorage = s.safeStorage; export default s;",
)}`;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier === "electron") return { url: ${JSON.stringify(stubUrl)}, shortCircuit: true };
  return next(specifier, context);
}`)}`);

const { LocalSyncStore } = await import("../src/desktop/main/sync/local-sync-store.js");
const { ApplicationSyncStore } = await import(
  "../src/desktop/main/application-library/application-sync-store.js"
);
const { InboxSignalApplicationService } = await import(
  "../src/desktop/main/agent-task/inbox-signal-application-service.js"
);

after(() => rm(userData, { recursive: true, force: true, maxRetries: 5 }));

test("an inbox Tracker Proposal is refused after a local edit of its Application", async () => {
  const value = await setup(true);
  const proposal = await value.service.prepare(value.signalId);
  assert.equal(proposal.companyName, "Acme");
  // The user renames the Application while the approval card still shows "Acme".
  const edited = await value.applications.updateApplication(
    value.application.id, { ...updateOf(value.application), companyName: "Other Co" },
  );
  assert.equal(edited.entityVersion, value.application.entityVersion);
  await assert.rejects(value.service.execute(proposal.id), /已变化/u);
  const current = await value.applications.getApplication(value.application.id);
  assert.equal(current.pendingConfirmation, true);
  value.store.close();
});

test("an unchanged inbox Tracker Proposal still executes on the local store", async () => {
  const value = await setup(true);
  const proposal = await value.service.prepare(value.signalId);
  const result = await value.service.execute(proposal.id);
  assert.equal(result.application.pendingConfirmation, false);
  value.store.close();
});

test("an inbox Application candidate is refused after a local edit", async () => {
  const value = await setup(false);
  const reader = new InboxApplicationCandidateReader(
    "conversation", value.harness, value.applications,
  );
  const page = await reader.search({ eventId: value.eventId });
  const reference = page.items[0]!.applicationRef;
  assert.equal(await reader.resolve(value.eventId, reference), value.application.id);
  await value.applications.updateApplication(
    value.application.id, { ...updateOf(value.application), roleName: "Designer" },
  );
  await assert.rejects(reader.resolve(value.eventId, reference), /已变化/u);
  // Reading again issues the current version, which then resolves.
  const fresh = await reader.search({ eventId: value.eventId });
  assert.equal(await reader.resolve(value.eventId, fresh.items[0]!.applicationRef), value.application.id);
  value.store.close();
});

async function setup(pendingConfirmation: boolean) {
  const store = await LocalSyncStore.open(
    "local://desktop", `user-${Math.random().toString(16).slice(2)}`,
  );
  const applications = new ApplicationSyncStore(store, () => undefined, async () => undefined);
  const application = await applications.createApplication({
    companyName: "Acme", roleName: "Backend Engineer", deliveryMethod: "manual",
    pendingConfirmation,
  });
  const harness = new AgentHarnessServices(
    "owner",
    new AgentHarnessStateRepository("owner", new MemoryAgentHarnessStatePersistence()),
  );
  const task = await harness.tasks.create("conversation", "Track recruiting mail");
  const now = Date.now();
  await harness.grants.create({
    ownerId: "owner", taskId: task.id, taskGoalHash: task.goalHash,
    allowedDomains: [], blockedDomains: [],
    allowedActions: ["tracker.application.read", "tracker.application.update", "task.lifecycle"],
    jobCriteria: {}, assetPolicy: {}, answerPolicy: {}, connectorPolicy: {},
    submissionBudget: {}, unattended: true,
    validFrom: new Date(now - 1_000).toISOString(),
    expiresAt: new Date(now + 60_000).toISOString(), policyVersion: "be5",
    confirmedByUserAt: new Date(now).toISOString(),
  });
  await harness.tasks.startRun({ taskId: task.id, wakeCause: "user" });
  const event = await harness.events.enqueue({
    taskId: task.id, source: "mail", type: "mail.message_received",
    trust: "external_untrusted", occurredAt: "2026-08-22T10:00:00Z",
    dedupeKey: "mail-confirmation", payloadRef: "evidence-1", payloadHash: "hash",
  });
  const signal = await harness.signals.record({
    taskId: task.id, eventId: event.id, provider: "gmail", connectionId: "gmail-1",
    direction: "received", sourceMessageId: "mail-confirmation", sourceMessageHash: "hash",
    sender: "jobs@example.com", subject: "Application received",
    receivedAt: "2026-08-22T10:00:00Z", kind: "application_confirmation", confidence: 95,
    applicationId: application.id, rationale: "Explicit confirmation.",
    evidenceQuotes: ["received"],
  });
  const service = new InboxSignalApplicationService("conversation", harness, applications);
  return { store, applications, application, harness, service, signalId: signal.id, eventId: event.id };
}

function updateOf(value: ApplicationRecord): ApplicationUpdateInput {
  return {
    jdId: value.jdId, resumeId: value.resumeId, companyName: value.companyName,
    roleName: value.roleName, deliveryMethod: value.deliveryMethod, targetUrl: value.targetUrl,
    appliedAt: value.appliedAt, pendingConfirmation: value.pendingConfirmation,
    companyBusiness: value.companyBusiness, roleSummary: value.roleSummary,
    companyCulture: value.companyCulture, rejectionReason: value.rejectionReason,
  };
}
