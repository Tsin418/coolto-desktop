import assert from "node:assert/strict";
import test from "node:test";
import { ref } from "vue";

import { projectJobRepository } from "../src/job-assets/repository-projection.js";
import { filterJds, tuckedAway } from "../src/desktop/renderer/src/job-assets/job-repository-filter.js";
import { repositoryApplication, repositoryJd } from "./support/job-repository-fixture.js";

const jd = (id: string, value: Record<string, unknown>) => ({ ...repositoryJd(id), ...value });
// Bundler paths of the renderer keep these out of the Node program.
const assets = "../src/desktop/renderer/src/job-assets/";
const { defaultJobRepositoryNavigation } = await import(`${assets}job-repository-navigation.js`);
const { useRepositoryNavigation } = await import(`${assets}use-repository-navigation.js`);

/** "open" was saved to apply for, "sent" was applied for with its text, the others came from a table. */
const snapshot = (ids = ["open", "sent", "bare1", "bare2"]) => projectJobRepository({
  jds: ids.map((id, index) => jd(id, {
    title: `岗位 ${id}`, ...(id.startsWith("bare") ? { rawText: "" } : {}),
    updatedAt: `2026-01-0${9 - (id === "open" ? 8 : index)}T00:00:00.000Z`,
  })) as never,
  resumes: [],
  applications: ids.filter((id) => id !== "open").map((id) => repositoryApplication(`app-${id}`, id, null)) as never,
});
const ids = (items: { id: string }[]) => items.map((item) => item.id);

test("the list of all jobs keeps imported applications without a description apart", () => {
  const { jds } = snapshot();
  assert.equal(tuckedAway(jds), 2);
  // The one still to apply for comes first, although the others were touched later.
  assert.deepEqual(ids(filterJds(jds, "", "")), ["open", "sent"]);
  assert.deepEqual(ids(filterJds(jds, "", "applied_without_text")), ["bare1", "bare2"]);
  assert.deepEqual(ids(filterJds(jds, "", "applied")), ["sent", "bare1", "bare2"]);
});

test("a search finds every job, also from the group kept apart", () => {
  const { jds } = snapshot();
  assert.deepEqual(ids(filterJds(jds, "bare2", "")), ["bare2"]);
  assert.deepEqual(ids(filterJds(jds, "open", "applied_without_text")), ["open"]);
});

test("nothing is kept apart while there is nothing else to show", () => {
  const { jds } = snapshot(["bare1", "bare2"]);
  assert.equal(tuckedAway(jds), 0);
  assert.equal(filterJds(jds, "", "").length, 2);
});

test("a job opened from the board is shown although the list keeps it apart", () => {
  const data = ref(snapshot());
  const start = { ...defaultJobRepositoryNavigation("jobs"), selectedJdId: "bare2", detailOpen: true };
  const list = useRepositoryNavigation(start, ref({ jds: [], resumes: [], deliveryResumeFiles: [] } as ReturnType<typeof snapshot>), () => undefined);
  assert.equal(list.tuckedNote.value.count, 0);
  const opened = useRepositoryNavigation(start, data, () => undefined);
  opened.showJd("bare2");
  assert.equal(opened.jobFilter.value, "applied_without_text");
  assert.ok(opened.jds.value.some((item: { id: string }) => item.id === opened.selectedJdId.value));
  opened.showJd("sent");
  assert.equal(opened.jobFilter.value, "");
});

test("going back to all jobs forgets a selected job of the group, so the next visit does not return to it", () => {
  const data = ref(snapshot());
  const list = useRepositoryNavigation(defaultJobRepositoryNavigation("jobs"), data, () => undefined);
  list.showJd("bare2");
  list.filterJobs("");
  assert.deepEqual([list.jobFilter.value, list.selectedJdId.value, list.detailOpen.value], ["", null, false]);
  list.selectJd("sent");
  list.filterJobs("applied");
  assert.equal(list.selectedJdId.value, "sent", "a job the new list still has stays selected");
});

test("the note about the group shows only over the list of all jobs and over the group", () => {
  const data = ref(snapshot());
  const list = useRepositoryNavigation(defaultJobRepositoryNavigation("jobs"), data, () => undefined);
  assert.deepEqual(list.tuckedNote.value, { count: 2, open: false });
  list.filterJobs("applied");
  assert.deepEqual(list.tuckedNote.value, { count: 0, open: false }, "that list has them, so there are no others");
  list.filterJobs("applied_without_text");
  assert.equal(list.tuckedNote.value.open, true);
  list.query.value = "open";
  assert.deepEqual(list.tuckedNote.value, { count: 0, open: false }, "a search lists every job");
});
