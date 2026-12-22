import assert from "node:assert/strict";
import test from "node:test";

import { AiNativeLoopService } from
  "../src/desktop/main/agent-task/ai-native-loop-service.js";
import { normalizeFollowUpSchedule } from
  "../src/desktop/main/agent-task/ai-native-follow-up-policy.js";

// "Complete the assessment by 12 March" must stay on the user's 12 March. A
// date-only value used to become UTC midnight, the evening of the 11th in New York.
const ZONES = ["America/New_York", "Asia/Shanghai", "UTC"];

test("a date-only or offset-less reminder time keeps the user's calendar day", async () => {
  await inZones(async () => {
    const value = loop();
    await value.service.prepareReminder({ applicationId: "app-1", title: "Due", remindAt: "2026-03-12" });
    assert.equal(value.reminder, new Date(2026, 2, 12, 9).toISOString(), "a reminder for a day fires at 09:00");
    await value.service.prepareReminder({
      applicationId: "app-1", title: "Due", remindAt: "2026-03-12T09:30:00",
    });
    assert.equal(value.reminder, new Date(2026, 2, 12, 9, 30).toISOString());
    await value.service.prepareReminder({
      applicationId: "app-1", title: "Due", remindAt: "2026-03-12T09:30:00+08:00",
    });
    assert.equal(value.reminder, "2026-03-12T01:30:00.000Z");
    await assert.rejects(value.service.prepareReminder({
      applicationId: "app-1", title: "Due", remindAt: "next Friday",
    }), /ISO-8601/u);
  });
});

test("a date-only risk deadline keeps the user's calendar day", async () => {
  await inZones(async () => {
    const value = loop();
    const notice = await value.service.createRiskNotice({
      signalId: "signal-1", severity: "review", title: "Assessment", rationale: "Due",
      deadlineAt: "2026-03-12",
    });
    assert.equal(deadlineOf(notice), new Date(2026, 2, 12).toISOString());
    const explicit = await value.service.createRiskNotice({
      signalId: "signal-1", severity: "review", title: "Assessment", rationale: "Due",
      deadlineAt: "2026-09-04T09:00:00Z",
    });
    assert.equal(deadlineOf(explicit), "2026-09-04T09:00:00.000Z");
    await assert.rejects(value.service.createRiskNotice({
      signalId: "signal-1", severity: "review", title: "Assessment", rationale: "Due",
      deadlineAt: "Friday",
    }), /ISO-8601/u);
  });
});

test("a follow-up wall time is read in the follow-up's own time zone", async () => {
  const now = Date.parse("2026-01-01T00:00:00Z");
  await inZones(async () => {
    assert.deepEqual(normalizeFollowUpSchedule("2026-03-12T09:00:00", "America/New_York", now), {
      scheduledFor: "2026-03-12T13:00:00.000Z", timezone: "America/New_York",
    });
    assert.equal(normalizeFollowUpSchedule("2026-03-12", "Asia/Tokyo", now).scheduledFor,
      "2026-03-11T15:00:00.000Z");
    assert.equal(normalizeFollowUpSchedule("2026-03-12T09:00:00Z", "Asia/Tokyo", now).scheduledFor,
      "2026-03-12T09:00:00.000Z");
    assert.throws(() => normalizeFollowUpSchedule("12 March", "Asia/Tokyo", now), /跟进计划时间无效/u);
  });
});

function loop() {
  const value = { reminder: "" };
  const harness = {
    tasks: { findRunningByConversation: async () => ({ id: "task-1", activeRunId: "run-1" }) },
    grants: { getActive: async () => ({ grant: {
      allowedActions: ["reminder.prepare", "risk.write"],
      assetPolicy: { applicationId: "app-1" },
      jobCriteria: { loopKind: "risk_deadline_watch" }, connectorPolicy: {},
    }, revocation: null }) },
    signals: { get: async () => ({
      id: "signal-1", applicationId: "app-1", direction: "received", kind: "deadline",
      contentHash: "hash", evidenceQuotes: ["Complete by 12 March"], securityFlags: [],
    }) },
    aiNativeArtifacts: { create: async (draft: Record<string, unknown>) => draft },
  };
  const service = new AiNativeLoopService("conversation", harness as never,
    { getApplication: async () => ({ id: "app-1" }) } as never,
    {} as never, {} as never, {} as never, {} as never,
    { prepareCreate: async (_id: string, input: { remindAt: string }) => {
      value.reminder = input.remindAt;
      return { id: "proposal-1" };
    } } as never);
  return Object.assign(value, { service });
}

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

function deadlineOf(artifact: { kind: string }): unknown {
  assert.equal(artifact.kind, "risk_notice");
  return (artifact as { deadlineAt?: unknown }).deadlineAt;
}
