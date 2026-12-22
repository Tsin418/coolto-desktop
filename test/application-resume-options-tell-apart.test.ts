import assert from "node:assert/strict";
import test from "node:test";

import type { LocalEntity } from "../src/desktop/main/sync/local-sync-types.js";
import { ApplicationSyncStore } from "../src/desktop/main/application-library/application-sync-store.js";
import { loadComponent, mountSfc, registerSfc, stubs } from "./support/tracker-sfc.js";

registerSfc(["ApplicationEditorFields"]);

const TITLE = "后端开发工程师";

function library(entities: Array<[type: string, id: string, payload: Record<string, unknown>, operation?: string]>) {
  const rows = entities.map(([entityType, entityId, payload, operation = "upsert"]) => ({
    entityType, entityId, entityVersion: 1, localVersion: 1, syncStatus: "clean", operation,
    changedAt: "2026-12-22T13:00:00.000Z", payload,
  }) as unknown as LocalEntity);
  const find = (type: string, id: string) =>
    rows.find((row) => row.entityType === type && row.entityId === id);
  const storage = {
    listEntities: (type: string) => rows.filter((row) => row.entityType === type),
    getEntity: find,
    enqueue: (change: { entityType: string; entityId: string; localPayload: Record<string, unknown> }) => {
      rows.push({ entityType: change.entityType, entityId: change.entityId, entityVersion: null, localVersion: 1,
        syncStatus: "pending", operation: "create", changedAt: "", payload: change.localPayload } as never);
    },
  };
  return new ApplicationSyncStore(storage as never, () => undefined, async () => undefined);
}

const resume = (jdId: string | null) => ({ title: TITLE, jdId, status: "active", contentHash: "e".repeat(64) });
const store = () => library([
  ["job_description", "jd-same", { title: TITLE }],
  ["job_description", "jd-other", { title: "Go 开发工程师" }],
  ["job_description", "jd-deleted", { title: "已删除岗位" }, "delete"],
  ["resume", "general", resume(null)],
  ["resume", "tailored", resume("jd-same")],
  ["resume", "tailored-go", resume("jd-other")],
  ["resume", "orphan", resume("jd-deleted")],
]);

// A general and a tailored resume often share a title; both read "后端开发工程师" in the form.
test("resumes of the same title can be told apart in the application form", async () => {
  const references = await store().listReferenceOptions();
  mountSfc(await loadComponent("ApplicationEditorFields"), {
    references, requireReferences: true, form: {}, modelValue: {},
  });
  const options = stubs("DialogSelect").flatMap((select) => select.options as Array<{ value: string; label: string }>);
  const label = (id: string) => options.find((option) => option.value === id)?.label;
  assert.equal(label("general"), `${TITLE} · 通用简历`);
  assert.equal(label("tailored"), `${TITLE} · 针对性简历`);
  assert.equal(label("tailored-go"), `${TITLE} · 针对性简历 · Go 开发工程师`);
  assert.equal(label("orphan"), `${TITLE} · 目标 JD 已缺失`);
  assert.equal(label("jd-same"), TITLE, "job options are unchanged");
});

test("the application still saves the plain resume title", async () => {
  const applications = store();
  assert.ok((await applications.listReferenceOptions()).resumes.every((option) => option.title === TITLE));
  const saved = await applications.createApplication({
    companyName: "星河科技", roleName: TITLE, jdId: "jd-other", resumeId: "tailored-go",
    deliveryMethod: "manual", appliedAt: "2026-12-22T13:29:00.000Z",
  } as never);
  assert.equal(saved.resumeTitleSnapshot, TITLE);
  assert.equal(saved.jdTitleSnapshot, "Go 开发工程师");
});
