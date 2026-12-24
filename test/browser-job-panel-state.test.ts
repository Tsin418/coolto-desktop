import assert from "node:assert/strict";
import test from "node:test";
import { nextTick, ref, type Ref } from "vue";

import type { BrowserJobsShellApi, BrowserPageJobsView, BrowserSaveJobResult, BrowserTabState } from "../src/desktop/shared/types.js";

// A renderer module; the variable keeps it out of the Node program of the type check.
const panelModule = "../src/desktop/renderer/src/browser-shell/use-page-jobs.js";
const { usePageJobs } = (await import(panelModule)) as {
  usePageJobs(shell: BrowserJobsShellApi, tab: () => BrowserTabState | undefined): {
    open: Ref<boolean>; form: Ref<{ title: string }>; savedJob: Ref<string | undefined>; message: Ref<unknown>;
    ticked: Ref<string[]>; toggle(): Promise<void>; save(): Promise<void>; saveChosen(): Promise<void>;
  };
};

// Without a company the job waits for the user; with one it is kept at once.
const viewOf = (title: string, company = ""): BrowserPageJobsView => ({ readId: title, job: { title, company, location: "", requirementLines: 3 }, jobs: [] });

function setup() {
  const tab = ref({ id: "t", url: "https://jobs.example/1", title: "Job" } as BrowserTabState);
  const answers: Array<(value: BrowserSaveJobResult) => void> = [];
  const jobs = usePageJobs({
    readPageJobs: async () => viewOf(tab.value.url!),
    savePageJob: () => new Promise<BrowserSaveJobResult>((done) => { answers.push(done); }),
  } as unknown as BrowserJobsShellApi, () => tab.value);
  return { tab, answers, jobs };
}

test("news about the same page neither closes the panel nor loses what was typed", async () => {
  const { tab, jobs } = setup();
  await jobs.toggle();
  jobs.form.value.title = "Corrected";
  for (const change of [{ title: "(1) new message" }, { isLoading: true }, { loadPhase: "complete" as const }]) {
    tab.value = { ...tab.value, ...change };
    await nextTick();
  }
  assert.deepEqual([jobs.open.value, jobs.form.value.title], [true, "Corrected"]);
  tab.value = { ...tab.value, url: "https://jobs.example/2" };
  await nextTick();
  assert.equal(jobs.open.value, false, "another page is another job");
});

test("what came of a list is told without counting what did not happen", async () => {
  const url = "https://jobs.example/7";
  const jobs = usePageJobs({
    readPageJobs: async () => ({ readId: "r", jobs: [{ url, title: "Job", facts: "", saved: false }] }),
    savePageJobs: async () => ({ items: [{ url, state: "failed" }], reason: "网页已不存在" }),
  } as unknown as BrowserJobsShellApi, () => undefined);
  await jobs.toggle();
  jobs.ticked.value = [url];
  await jobs.saveChosen();
  assert.deepEqual(jobs.message.value, { text: "1 个没有存上：网页已不存在", failed: true });
});

test("a save that ends after the user moved on says nothing about the next page", async () => {
  const { tab, answers, jobs } = setup();
  await jobs.toggle();
  const saving = jobs.save();
  tab.value = { ...tab.value, url: "https://jobs.example/2" };
  await nextTick();
  await jobs.toggle();
  answers[0]!({ jdId: "jd-1", title: "Job 1", state: "saved" });
  await saving;
  assert.deepEqual([jobs.savedJob.value, jobs.message.value, jobs.form.value.title], [undefined, undefined, "https://jobs.example/2"]);
});

test("one click keeps a job that was read whole, and only such a job", async () => {
  const saved: string[] = [];
  const keep = async (view: BrowserPageJobsView) => {
    const jobs = usePageJobs({
      readPageJobs: async () => view,
      savePageJob: async ({ readId }: { readId: string }) => { saved.push(readId); return { jdId: "jd-1", title: readId, state: "saved" }; },
    } as unknown as BrowserJobsShellApi, () => undefined);
    await jobs.toggle();
    await nextTick();
    return jobs;
  };
  const whole = await keep(viewOf("whole", "Acme"));
  assert.deepEqual([saved, whole.savedJob.value], [["whole"], "jd-1"]);
  const { job } = viewOf("x", "Acme");
  await keep(viewOf("no company"));
  await keep({ readId: "noted", job: { ...job!, notice: "请核对" }, jobs: [] });
  await keep({ readId: "beside a list", job: job!, jobs: [{ url: "https://jobs.example/2", title: "Other", facts: "", saved: false }] });
  await keep({ readId: "kept before", job: { ...job!, saved: { jdId: "jd-0", completes: true } }, jobs: [] });
  assert.deepEqual(saved, ["whole"], "anything unsure waits for the button");
});
