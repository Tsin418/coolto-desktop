import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";

import type { ExperienceReader, JdReader } from "../src/api/types.js";
import type { StoredConversation } from "../src/desktop/main/conversation-record.js";
import { createMatchEmitter, refreshMatchReports } from "../src/desktop/main/match-emitter.js";
import { MatchReportStore } from "../src/match/report-store.js";
import { createPrepareMatchAnalysisTool } from "../src/tools/prepare-match-analysis.js";
import { removeHarnessUserData } from "./support/desktop-agent-runtime-harness.js";

test.after(removeHarnessUserData);
// Loaded after the harness has replaced Electron.
const { ConversationMatchReports } = await import("../src/desktop/main/conversation-artifact-reports.js");

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const ORIGINAL = "主导 React 组件开发";

function world() {
  const experience = {
    status: "active", syncStatus: "clean", deletedAt: null as string | null,
    title: "前端工程师", revisionId: "rev-1", content: ORIGINAL,
  };
  const jd = { jdHash: "jd-hash-1", requirementText: "精通 React" };
  let experienceError: Error | undefined;
  let jdError: Error | undefined;
  const experiences = {
    getExperience: async (id: string) => {
      if (experienceError) throw experienceError;
      const { revisionId, content, ...rest } = experience;
      return {
        ...rest, id, currentRevisionId: revisionId,
        currentRevision: { id: revisionId, experienceId: id, content, revisionHash: hash(content) },
      };
    },
  } as unknown as ExperienceReader;
  const jds = {
    getJd: async (id: string) => {
      if (jdError) throw jdError;
      return {
        id, title: `岗位 ${id}`, company: null, jdHash: jd.jdHash,
        requirements: [{
          id: "req-1", text: jd.requirementText, category: "skill", importance: "high",
          keywords: [], weight: null, v2Importance: "must_have", v2Category: null,
        }],
      };
    },
  } as unknown as JdReader;
  const store = new MatchReportStore();
  const sent: Array<{ conversationId: string; reportId: string; jdId: string; expired: boolean }> = [];
  const target = {
    isDestroyed: () => false,
    send: (_channel: string, payload: { conversationId: string; event: { data: never } }) => {
      sent.push({ conversationId: payload.conversationId, ...payload.event.data as object } as never);
    },
  } as never;
  const record = {} as StoredConversation;
  const matchReports = new ConversationMatchReports(async (_id, change) => change(record));
  matchReports.connect({ jds, experiences });
  const emit = createMatchEmitter(target, store, { matchReports });
  const analyze = (jdId = "jd-1") => createPrepareMatchAnalysisTool(jds, experiences, store)
    .execute("call", {
      jdId,
      dimensions: (["skills", "experience", "education", "overallImpression"] as const)
        .map((dimension) => ({ dimension, score: 80, rationale: "r" })),
      highlights: [],
      gaps: [{ requirementId: "req-1", explanation: "e", suggestion: "s" }],
      usedExperiences: [{
        experienceId: "exp-1", revisionId: experience.revisionId, contentHash: hash(experience.content),
      }],
      coverageRatio: 0, evidenceCompleteness: 0,
    });
  return {
    experience, jd, sent, emit, analyze, refresh: () => refreshMatchReports(target, { matchReports }),
    failExperience: (error: Error | undefined) => { experienceError = error; },
    failJd: (error: Error | undefined) => { jdError = error; },
  };
}

const CHANGES: Record<string, (w: ReturnType<typeof world>) => void> = {
  "a cited experience is rewritten": (w) => {
    w.experience.revisionId = "rev-2";
    w.experience.content = "主导 Vue 组件开发";
  },
  "a cited experience is archived": (w) => { w.experience.status = "archived"; },
  "a cited experience is deleted": (w) => w.failExperience(new Error("经历 exp-1 不存在")),
  "the job description text changes": (w) => { w.jd.jdHash = "jd-hash-2"; },
  "a requirement of the job changes": (w) => { w.jd.requirementText = "精通 Vue"; },
  "the job description is deleted": (w) => w.failJd(new Error("JD jd-1 不存在")),
};

for (const [name, change] of Object.entries(CHANGES)) {
  test(`an earlier match report is marked expired once ${name}`, async () => {
    const w = world();
    await w.analyze();
    await w.emit("chat-1");
    change(w);
    await w.refresh();
    assert.deepEqual(w.sent.map(({ expired }) => expired), [false, true]);
    assert.equal(w.sent[1]!.reportId, w.sent[0]!.reportId, "the existing card is updated in place");
    assert.equal(w.sent[1]!.conversationId, "chat-1");
    await w.refresh();
    assert.equal(w.sent.length, 2, "an expired report is announced once");
  });
}

test("a report stays valid while nothing it used has changed", async () => {
  const w = world();
  await w.analyze();
  await w.emit("chat-1");
  w.experience.title = "高级前端工程师"; // metadata only: the cited revision is the same
  await w.refresh();
  assert.equal(w.sent.length, 1);
});

test("a temporary read failure does not expire a report", async () => {
  const w = world();
  await w.analyze();
  await w.emit("chat-1");
  w.failExperience(new Error("同步 Store 尚未启动"));
  await w.refresh();
  assert.equal(w.sent.length, 1);
});

test("only the reports that used the changed data expire, and a new analysis is valid", async () => {
  const w = world();
  await w.analyze();
  await w.emit("chat-1");
  w.experience.revisionId = "rev-2";
  w.experience.content = "主导 Vue 组件开发";
  await w.analyze();
  await w.emit("chat-1");
  await w.refresh();
  const latest = new Map(w.sent.map((item) => [item.reportId, item.expired]));
  assert.deepEqual([...latest.values()], [true, false]);
});

test("two analyses finishing before the first event still both get a card", async () => {
  const w = world();
  await Promise.all([w.analyze("jd-A"), w.analyze("jd-B")]);
  await w.emit("chat-1");
  await w.emit("chat-1");
  assert.deepEqual(w.sent.map((item) => item.jdId).sort(), ["jd-A", "jd-B"]);
});
