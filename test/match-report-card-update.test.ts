import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

import type { MatchReportArtifactData } from "../src/desktop/shared/types.js";

const shared = new URL("../src/desktop/shared/", import.meta.url);
registerHooks({
  resolve: (specifier, context, next) => next(specifier.startsWith("@desktop/")
    ? new URL(`${specifier.slice("@desktop/".length)}.ts`, shared).href : specifier, context),
});
// A computed path: the Node type check does not know the renderer's aliases.
const { useMatchReports } = await import(
  new URL("../src/desktop/renderer/src/chat/use-match-reports.ts", import.meta.url).href,
);

const report = (expired: boolean) => ({ reportId: "r1", jdTitle: "前端工程师", expired }) as MatchReportArtifactData;

test("an expired report updates its card in place and the open detail panel", () => {
  const reports = useMatchReports();
  reports.switchConversation("chat-1");
  reports.add("chat-1", report(false));
  reports.anchorPending("chat-1", "message-1");
  reports.openDetail("r1");
  reports.add("chat-1", report(true));
  assert.equal(reports.matchReports.value.length, 1);
  assert.equal(reports.matchReports.value[0]!.anchorMessageId, "message-1", "the card keeps its place");
  assert.equal(reports.matchReports.value[0]!.expired, true);
  assert.equal(reports.activeMatchReport.value?.expired, true, "the open panel stops offering the report");
});

test("an update for a report that is not open leaves the panel closed", () => {
  const reports = useMatchReports();
  reports.switchConversation("chat-1");
  reports.add("chat-1", report(false));
  reports.add("chat-1", report(true));
  assert.equal(reports.activeMatchReport.value, undefined);
});
