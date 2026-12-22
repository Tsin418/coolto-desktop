import assert from "node:assert/strict";
import test from "node:test";

import { splitEvidenceRanges } from "../src/resume/evidence-ranges.js";
import { splitEvidenceSentences } from "../src/resume/evidence-sentences.js";
import { structuralEvidenceCandidates } from "../src/resume/quality/evidence-candidates.js";
import { workspaceEvidenceRecords } from "../src/resume/workspace/agent-workspace-evidence.js";
import { createReadySaveFixture } from "./support/resume-save-fixture.js";

const facts = (text: string) => splitEvidenceSentences(text).map((range) => range.text);

test("an English sentence is one fact, however its length compares with a Chinese one", () => {
  const sentence = "Split 1 order monolith into 6 Go services and planned the migration of 48 interfaces, cutting core P99 " +
    "latency from 820 ms to 210 ms with no payment incident during the whole migration";
  assert.ok(sentence.length > 180);
  assert.deepEqual(facts(`${sentence}. Led a team of 5.`), [`${sentence}.`, "Led a team of 5."]);
});

test("a full stop inside a name, number or abbreviation does not end a fact", () => {
  for (const text of [
    "使用 Node.js 和 Vue.js 重构后台，首屏时间由 3.2 秒降至 1.1 秒。",
    "Built the Node.js gateway for example.com, serving 1,200 requests per second.",
    "Worked with Acme Inc. on billing, e.g. invoices vs. receipts, for approx. 30% of all U.S. customers.",
    "Research with J. Smith at St. Mary Hospital.",
  ]) assert.deepEqual(facts(text), [text]);
  assert.deepEqual(facts("1. Built A.\n2. Built the tool B!\n“Shipped it.” Then C followed"),
    ["Built A.", "Built the tool B!", "“Shipped it.”", "Then C followed"]);
  assert.deepEqual(facts("负责 React.负责测试！完成上线"), ["负责 React.", "负责测试！", "完成上线"]);
});

test("a sentence that is too long is cut where a clause ends, and never loses text", () => {
  const list = "covering Kafka, Redis, MySQL and 1,200 internal interfaces of the order, payment and refund services ";
  const english = `Rebuilt the platform ${list.repeat(3)}for all teams, reducing the ${"time for each release of the product ".repeat(5)}by half`;
  const cut = facts(english);
  assert.equal(cut.length, 2);
  assert.match(cut[0]!, /for all teams,$/u);
  assert.match(cut[1]!, /^reducing the/u);
  assert.equal(cut.join(" "), english);
  const chinese = `${"负责订单中台的服务拆分与稳定性建设，".repeat(14)}完成迁移`;
  assert.deepEqual(facts(chinese), splitEvidenceRanges(chinese).map((range) => range.text), "Chinese is cut as before");
  assert.ok(facts(chinese).every((text) => text.length <= 180));
});

test("statements that can each stand alone become facts of their own, parts of a list do not", () => {
  const a = "Analyzed the demand of institutional clients across all regulated trading and custody accounts,";
  const b = "mapped the revenue drivers of several client segments and their compliance workflows,";
  const c = "and delivered recommendations for product planning to the management of three regions.";
  assert.deepEqual(facts(`${a} ${b} ${c}`), [a, `${b} ${c}`]);
  const long = c.replace("regions.", "regions and their local partners in the market.");
  assert.deepEqual(facts(`${b} ${long}`), [b, long.replace("and ", "")]);
  const list = "Built the monitoring of all order services in three regions with Prometheus, distributed tracing, automated " +
    "alerts, shared dashboards and runbooks, cutting the mean time to recovery of incidents from 45 minutes to 12 minutes";
  assert.ok(list.length > 180);
  assert.deepEqual(facts(list), [list]);
});

test("text without any punctuation still stays within the size the model gets", () => {
  const parts = facts("word ".repeat(1_000));
  assert.ok(parts.length > 5 && parts.every((part) => part.length <= 720));
});

test("a draft from before keeps the facts its bullets and work units refer to", async () => {
  const { ready } = await createReadySaveFixture();
  const [first, ...rest] = ready.sourceSnapshot.experiences;
  const content = "使用 Node.js 重构后台服务。";
  const current = { ...ready.sourceSnapshot, experiences: [{ ...first!, content }, ...rest] };
  const { evidenceSplit, ...before } = current;
  assert.equal(evidenceSplit, "sentences-v2");
  for (const read of [
    (snapshot: typeof before) => structuralEvidenceCandidates(snapshot).map((fact) => fact.evidenceId),
    (snapshot: typeof before) => workspaceEvidenceRecords(snapshot).map((fact) => fact.evidenceId),
  ]) {
    const ids = (snapshot: typeof before) => read(snapshot).filter((id) => id.startsWith(`${first!.id}:`));
    assert.deepEqual(ids(current), [`${first!.id}:0:${content.length}`]);
    assert.equal(ids(before).length, 2);
  }
});
