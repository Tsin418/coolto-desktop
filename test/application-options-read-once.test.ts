import assert from "node:assert/strict";
import test from "node:test";

import { ApplicationAssets } from "../src/desktop/main/application-library/application-assets.js";
import type { LocalEntity } from "../src/desktop/main/sync/local-sync-types.js";

function library(rows: Array<[type: string, id: string, payload: Record<string, unknown>, operation?: string]>) {
  const entities = rows.map(([entityType, entityId, payload, operation = "upsert"]) => ({
    entityType, entityId, entityVersion: 1, localVersion: 1, syncStatus: "clean", operation,
    changedAt: "2026-12-22T13:00:00.000Z", payload,
  }) as unknown as LocalEntity);
  const reads = { lists: [] as string[], single: 0 };
  return {
    reads,
    assets: new ApplicationAssets({
      listEntities: (type) => {
        reads.lists.push(type);
        return entities.filter((entity) => entity.entityType === type);
      },
      getEntity: (type, id) => {
        reads.single += 1;
        return entities.find((entity) => entity.entityType === type && entity.entityId === id);
      },
    }),
  };
}

/** Every read decrypts a whole job or resume; the tracker asks for these choices after each change. */
test("the choices of the application form read every job and resume once", async () => {
  const { assets, reads } = library([
    ["job_description", "jd-b", { title: " 前端 ", company: " 星河 ", status: "archived" }],
    ["job_description", "jd-a", { title: "后端", company: "" }],
    ["job_description", "jd-deleted", { title: "已删除" }, "delete"],
    ["job_description", "jd-untitled", { title: "  " }],
    ["resume", "general", { title: "通用", jdId: null, qualityStatus: "failed" }],
    ["resume", "targeted", { title: "针对前端", jdId: "jd-b", qualityStatus: "passed" }],
    ["resume", "orphan", { title: "孤立", jdId: "jd-deleted", qualityStatus: "needs_revision" }],
    ["resume", "untitled-job", { title: "岗位无名", jdId: "jd-untitled" }],
  ]);
  const options = await assets.options();
  const byId = (items: ReadonlyArray<{ id: string }>) => Object.fromEntries(items.map((item) => [item.id, item]));

  assert.deepEqual(byId(options.jds), {
    "jd-a": { id: "jd-a", title: "后端" },
    "jd-b": { id: "jd-b", title: "前端", company: "星河", archived: true },
  });
  assert.deepEqual(byId(options.resumes), {
    general: { id: "general", title: "通用", belowStandard: true },
    orphan: { id: "orphan", title: "孤立", targetJdTitle: null, belowStandard: true },
    targeted: { id: "targeted", title: "针对前端", targetJdTitle: "前端", targetJdCompany: "星河" },
    "untitled-job": { id: "untitled-job", title: "岗位无名", targetJdTitle: null },
  });
  for (const list of [options.jds, options.resumes]) {
    assert.deepEqual(list.map((item) => item.title), list.map((item) => item.title)
      .sort((left, right) => left.localeCompare(right, "zh-CN")));
  }
  assert.deepEqual(reads.lists.sort(), ["job_description", "resume"]);
  assert.equal(reads.single, 0);
});
