import assert from "node:assert/strict";
import test from "node:test";

import {
  AgentHarnessStateRepository, MemoryAgentHarnessStatePersistence,
} from "../src/agent-task/agent-harness-state-repository.js";
import { PreferenceSuggestionStore } from "../src/desktop/main/agent-task/preference-suggestion-store.js";
import { ApplicationSignalReader } from "../src/desktop/main/preference/application-signal-reader.js";
import type { PreferenceKeyV1 } from "../src/preference/types.js";

// The section for learned suggestions had no source: it was always empty and its buttons did nothing.
const OWNER = "00000000-0000-4000-8000-000000000001";
const NOW = "2026-12-22T00:00:00.000Z";
const FROM = "2026-11-22T00:00:00.000Z";

function habits(jobs: Array<{ location: string | null; createdAt?: string; jdId?: string }>, known: PreferenceKeyV1[] = []) {
  const locations = new Map(jobs.map((job, index) => [job.jdId ?? `jd-${index}`, job.location]));
  const reader = new ApplicationSignalReader(
    { listApplications: async () => ({ nextCursor: null, items: jobs.map((job, index) => ({
      id: `app-${index}`, jdId: job.jdId ?? `jd-${index}`, createdAt: job.createdAt ?? "2026-12-10T00:00:00.000Z",
    })) }) } as never,
    { getJd: async (id: string) => {
      if (!locations.has(id)) throw new Error("JD 不存在");
      return { id, location: locations.get(id) };
    } } as never,
    { listPreferences: async () => known.map((key) => ({ key })) } as never,
  );
  const store = new PreferenceSuggestionStore(
    OWNER, new AgentHarnessStateRepository(OWNER, new MemoryAgentHarnessStatePersistence()),
  );
  return { reader, store, list: () => store.refresh(reader, FROM, NOW, NOW) };
}

test("three applications in one city become a suggestion that can be rejected for good", async () => {
  const { reader, store, list } = habits([
    { location: "上海市浦东新区" }, { location: "上海" }, { location: "上海 / 杭州" }, { location: "北京" },
  ]);
  const [suggestion, ...rest] = await list();
  assert.equal(rest.length, 0);
  assert.equal(suggestion!.key, "job_search.location_priority");
  assert.deepEqual(suggestion!.proposedValue, ["上海"]);
  assert.equal(suggestion!.observationCount, 3);
  await store.reject(suggestion!.id, reader.evidenceResolver(), NOW);
  assert.deepEqual(await list(), []);
  await store.clearSuppressions();
  assert.equal((await list()).length, 1);
});

test("the places come in the order of how often they were chosen", async () => {
  const { list } = habits([
    ...Array.from({ length: 3 }, () => ({ location: "杭州" })), ...Array.from({ length: 4 }, () => ({ location: "上海·徐汇" })),
  ]);
  assert.deepEqual((await list())[0]!.proposedValue, ["上海", "杭州"]);
});

test("remote jobs suggest the work mode, not a city called remote", async () => {
  const { list } = habits([{ location: "远程" }, { location: "Remote" }, { location: "远程办公" }]);
  const suggestions = await list();
  assert.deepEqual(suggestions.map(({ key, proposedValue }) => [key, proposedValue]), [["job_search.work_mode", "remote"]]);
});

test("nothing is suggested from too little, old, repeated or unknown data, or when a rule exists", async () => {
  const city = { location: "上海" };
  assert.deepEqual(await habits([city, city]).list(), [], "two applications are no habit");
  assert.deepEqual(await habits([city, city, { ...city, createdAt: "2026-10-01T00:00:00.000Z" }]).list(), []);
  assert.deepEqual(await habits([
    { ...city, jdId: "same" }, { ...city, jdId: "same" }, { ...city, jdId: "same" },
  ]).list(), [], "one job is one choice");
  assert.deepEqual(await habits([{ location: null }, { location: null }, { location: null }]).list(), []);
  assert.deepEqual(await habits([city, city, city], ["job_search.location_priority"]).list(), []);
});

test("rejecting one suggestion does not hide the others, and still holds after the next application", async () => {
  const jobs: Array<{ location: string }> = [
    { location: "上海 / 远程" }, { location: "上海 / 远程" }, { location: "上海 / 远程" },
  ];
  const first = habits(jobs);
  const both = await first.list();
  assert.deepEqual(both.map(({ key }) => key).sort(), ["job_search.location_priority", "job_search.work_mode"]);
  await first.store.reject(both.find(({ key }) => key === "job_search.location_priority")!.id,
    first.reader.evidenceResolver(), NOW);
  assert.deepEqual((await first.list()).map(({ key }) => key), ["job_search.work_mode"]);

  // Another job in the same city repeats the habit the user said no to.
  const later = habits([...jobs, { location: "上海" }]);
  const again = await first.store.refresh(later.reader, FROM, NOW, NOW);
  assert.deepEqual(again.map(({ key }) => key), ["job_search.work_mode"]);

  // A different answer is a new suggestion.
  const moved = habits(Array.from({ length: 3 }, () => ({ location: "杭州" })));
  assert.deepEqual((await first.store.refresh(moved.reader, FROM, NOW, NOW)).map(({ proposedValue }) => proposedValue), [["杭州"]]);
});
