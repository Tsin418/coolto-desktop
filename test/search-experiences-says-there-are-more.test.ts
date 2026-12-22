import assert from "node:assert/strict";
import test from "node:test";

import type { ExperienceReader } from "../src/api/types.js";
import { filterExperiences } from "../src/desktop/main/experience-library/experience-search.js";
import { createSearchExperiencesTool } from "../src/tools/search-experiences.js";

function library(size: number) {
  const all = Array.from({ length: size }, (_, index) => ({
    id: `exp-${index}`, category: "work", title: `经历 ${index}`, organization: "星河科技", role: "工程师", location: null,
    startDate: "2024-01", endDate: null, tags: [], status: "active", syncStatus: "clean", currentRevisionId: `rev-${index}`,
    updatedAt: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(), createdAt: "2026-01-01T00:00:00.000Z", deletedAt: null,
    currentRevision: { id: `rev-${index}`, content: `负责检索服务 ${index}` },
  }));
  return createSearchExperiencesTool({
    searchExperiences: async (options: object) => filterExperiences([...all] as never, options as never),
  } as unknown as ExperienceReader);
}
async function read(tool: ReturnType<typeof library>, params: object) {
  const result = await tool.execute("call", params as never);
  return JSON.parse((result.content[0] as { text: string }).text) as { nextCursor: string | null; items: unknown[]; notice?: string };
}

/** 100 is the most one call returns; the app keeps 200. The rest used to be left out of a resume without a word. */
test("a search that leaves experiences out says so, with how to read on and what to tell the user", async () => {
  const tool = library(130);
  const first = await read(tool, { limit: 100 });
  assert.equal(first.items.length, 100);
  assert.match(first.notice ?? "", /没有列出/u);
  assert.match(first.notice ?? "", /nextCursor/u);
  assert.match(first.notice ?? "", /告诉用户/u);

  const rest = await read(tool, { limit: 100, cursor: first.nextCursor });
  assert.equal(rest.items.length, 30);
  assert.equal("notice" in rest, false);
});

test("a search that shows everything has nothing to add", async () => {
  assert.equal("notice" in await read(library(100), { limit: 100 }), false);
});
