import assert from "node:assert/strict";
import test from "node:test";

import { AgentHarnessServices } from "../src/agent-task/agent-harness-services.js";
import {
  AgentHarnessStateRepository,
  MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import type { AgentEvidenceStore, AgentEvidenceV1 } from "../src/agent-task/evidence-types.js";
import type { BrowserAgentController } from "../src/browser/agent-control-types.js";
import { InboxSignalController } from "../src/inbox-signals/inbox-signal-controller.js";

// Webmail pages show local, often year-less times. The stored instant must not
// depend on the machine's time zone, so only an explicit Z/±HH:MM is accepted.
const ZONES = ["Asia/Shanghai", "America/New_York", "UTC"];
const EVIDENCE = "Aug 22, 10:00";

test("browser capture rejects receivedAt values without an explicit offset in every time zone", async () => {
  const offsetless = [
    "Aug 22, 10:00", "2026-08-22 10:00", "2026-08-22T10:00:00", "2026-08-22T10:00",
    "2026-08-22", "2026-08-22T10:00:00+0800", "1787392800000",
  ];
  await inZones(async () => {
    for (const receivedAt of offsetless) {
      await assert.rejects(capture(receivedAt), /receivedAt.*ISO-8601/u, receivedAt);
    }
  });
});

test("browser capture rejects calendar dates that do not exist instead of rolling them over", async () => {
  for (const receivedAt of [
    "2026-02-30T10:00:00Z", "2026-02-29T10:00:00Z", "2026-04-31T10:00:00+08:00",
    "2026-13-01T10:00:00Z", "2026-08-22T24:00:00Z", "2026-08-22T10:00:00+24:00",
  ]) {
    await assert.rejects(capture(receivedAt), /receivedAt.*ISO-8601/u, receivedAt);
  }
});

test("browser capture stores the same UTC instant for explicit offsets in every time zone", async () => {
  const cases: Array<[string, string]> = [
    ["2026-08-22T10:00:00+08:00", "2026-08-22T02:00:00.000Z"],
    ["2026-08-22T10:00+08:00", "2026-08-22T02:00:00.000Z"],
    ["2026-08-21T22:00:00-04:00", "2026-08-22T02:00:00.000Z"],
    ["2026-08-22T02:00:00.000Z", "2026-08-22T02:00:00.000Z"],
    ["2026-08-22T02:00:00.123456Z", "2026-08-22T02:00:00.123Z"],
    ["2028-02-29T10:00:00Z", "2028-02-29T10:00:00.000Z"],
  ];
  await inZones(async (zone) => {
    for (const [receivedAt, expected] of cases) {
      const { controller } = await setup();
      const captured = await controller.captureBrowser(input(receivedAt));
      assert.equal(captured.receivedAt, expected, `${zone} ${receivedAt}`);
      assert.equal((await controller.readEvent(captured.eventId)).receivedAt, expected);
    }
  });
});

async function inZones(run: (zone: string) => Promise<void>): Promise<void> {
  const original = process.env.TZ;
  try {
    for (const zone of ZONES) {
      process.env.TZ = zone;
      await run(zone);
    }
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
}

async function capture(receivedAt: string) {
  const { controller } = await setup();
  return controller.captureBrowser(input(receivedAt));
}

function input(receivedAt: string) {
  return {
    direction: "received" as const, directionEvidence: "Inbox",
    sender: "recruiter@example.com", subject: "Interview invitation",
    receivedAt, receivedAtEvidence: EVIDENCE,
    bodyText: "Your interview is scheduled for Monday at 10:00 HKT.",
  };
}

async function setup() {
  const harness = new AgentHarnessServices(
    "owner",
    new AgentHarnessStateRepository("owner", new MemoryAgentHarnessStatePersistence()),
    new MemoryEvidenceStore("owner"),
  );
  const task = await harness.tasks.create("conversation", "Track recruiting mail");
  const now = Date.now();
  await harness.grants.create({
    ownerId: "owner", taskId: task.id, taskGoalHash: task.goalHash,
    allowedDomains: ["mail.example"], blockedDomains: [],
    allowedActions: ["browser.read", "mail.read", "mail.classify", "task.lifecycle"],
    jobCriteria: {}, assetPolicy: {}, answerPolicy: {},
    connectorPolicy: { browserWebmail: true, mailConnectionIds: [] },
    submissionBudget: {}, unattended: true,
    validFrom: new Date(now - 1_000).toISOString(),
    expiresAt: new Date(now + 60_000).toISOString(),
    policyVersion: "be5", confirmedByUserAt: new Date(now).toISOString(),
  });
  await harness.tasks.startRun({ taskId: task.id, wakeCause: "user" });
  const pageText = [
    "Inbox", "recruiter@example.com", "Interview invitation", EVIDENCE,
    "Your interview is scheduled for Monday at 10:00 HKT.",
  ].join("\n");
  const browser = {
    snapshot: async () => ({
      tab: {
        id: "tab-mail", title: "Inbox", url: "https://mail.example/message/1",
        isActive: true, isLoading: false, canGoBack: true, canGoForward: false,
      },
      page: {
        url: "https://mail.example/message/1", title: "Interview invitation",
        metaDescription: "", ogTitle: "", ogDescription: "",
        text: pageText, textTruncated: false, formFields: [],
      },
      accessibility: [], accessibilityTruncated: false,
    }),
  } as unknown as BrowserAgentController;
  const controller = new InboxSignalController(
    "conversation", harness,
    { get: async () => { throw new Error("connection missing"); }, list: async () => [] },
    [], { getApplication: async (id) => ({ id }) }, browser, () => true,
  );
  return { controller };
}

class MemoryEvidenceStore implements AgentEvidenceStore {
  readonly #values = new Map<string, AgentEvidenceV1>();
  public constructor(private readonly ownerId: string) {}

  public async save(
    value: Omit<AgentEvidenceV1, "version" | "id" | "ownerId">,
  ): Promise<AgentEvidenceV1> {
    const saved: AgentEvidenceV1 = {
      version: 1, id: `00000000-0000-7000-8000-${String(this.#values.size).padStart(12, "0")}`,
      ownerId: this.ownerId, ...structuredClone(value),
    };
    this.#values.set(saved.id, saved);
    return structuredClone(saved);
  }

  public async read(id: string): Promise<AgentEvidenceV1 | undefined> {
    const value = this.#values.get(id);
    return value ? structuredClone(value) : undefined;
  }
  public async clearExpired(): Promise<number> { return 0; }
  public async clearAll(): Promise<void> { this.#values.clear(); }
}
