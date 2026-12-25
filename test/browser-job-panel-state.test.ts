import assert from "node:assert/strict";
import test from "node:test";
import { nextTick, ref, type Ref } from "vue";

import type { BrowserJobsShellApi, BrowserPageJobsView, BrowserSaveJobResult, BrowserTabState } from "../src/desktop/shared/types.js";

// A renderer module; the variable keeps it out of the Node program of the type check.
const panelModule = "../src/desktop/renderer/src/browser-shell/use-page-jobs.js";
const { usePageJobs } = (await import(panelModule)) as {
  usePageJobs(shell: BrowserJobsShellApi, tab: () => BrowserTabState | undefined): {
    open: Ref<boolean>; form: Ref<{ title: string }>; savedJob: Ref<string | undefined>; message: Ref<unknown>;
    ticked: Ref<string[]>; toggle(): Promise<void>; save(): Promise<void>; saveChosen(): Promise<void>; stop(): void; retry(): Promise<void>;
    progress: Ref<{ done: number; failed: number; total: number } | undefined>; failures: Ref<Array<{ title: string; message: string }>>;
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

test("a list is saved two at a time, can be stopped, and what failed is listed and tried again", async () => {
  const urls = [1, 2, 3, 4, 5].map((n) => `https://jobs.example/${n}`);
  const asked: Array<{ url: string; fresh: boolean }> = [];
  const answers: Array<() => void> = [];
  let broken = true;
  const tab = ref({ id: "t", url: "https://jobs.example/list" } as BrowserTabState);
  const jobs = usePageJobs({
    readPageJobs: async () => ({ readId: "r", jobs: urls.map((url, n) => ({ url, title: `Job ${n + 1}`, facts: "", saved: false })) }),
    savePageJobs: ({ urls: [url], fresh }: { urls: string[]; fresh: boolean }) => new Promise((done) => {
      asked.push({ url: url!, fresh });
      answers.push(() => done(url === urls[1] && broken ? { items: [{ url, state: "failed" }], reason: "网页已不存在" } : { items: [{ url, state: "saved" }] }));
    }),
  } as unknown as BrowserJobsShellApi, () => tab.value);
  const settle = () => new Promise((done) => { setTimeout(done); });
  await jobs.toggle();
  jobs.ticked.value = [...urls];
  const saving = jobs.saveChosen();
  assert.deepEqual(asked, [{ url: urls[0], fresh: true }, { url: urls[1], fresh: false }]);
  answers.splice(0).forEach((answer) => answer());
  await settle();
  assert.deepEqual(jobs.progress.value && [jobs.progress.value.done, jobs.progress.value.failed, jobs.progress.value.total], [1, 1, 5]);

  // Saving goes on when the panel is closed, and can still be stopped from the next one.
  tab.value = { ...tab.value, url: "https://jobs.example/other" };
  await nextTick();
  assert.equal(jobs.progress.value?.total, 5);
  jobs.stop();
  answers.splice(0).forEach((answer) => answer());
  await saving;
  assert.equal(asked.length, 4, "the fifth was never asked for");
  assert.deepEqual(jobs.message.value, { text: "已保存 3 个。 1 个没有存上：网页已不存在 已停下，还有 1 个没有存。", failed: true });

  await jobs.toggle();
  jobs.ticked.value = [urls[1]!];
  broken = true;
  const again = jobs.saveChosen();
  answers.splice(0).forEach((answer) => answer());
  await again;
  assert.deepEqual(jobs.failures.value.map(({ title, message }) => [title, message]), [["Job 2", "网页已不存在"]]);
  broken = false;
  const retried = jobs.retry();
  answers.splice(0).forEach((answer) => answer());
  await retried;
  assert.deepEqual([asked.at(-1)!.url, jobs.failures.value], [urls[1], []]);
});

test("a list that was saved while the panel was closed keeps its count, its stop button and its retry", async () => {
  const tab = ref({ id: "t", url: "https://jobs.example/list" } as BrowserTabState);
  const listed = ["1", "2", "3"].map((id) => ({ url: `https://jobs.example/${id}`, title: `Job ${id}`, facts: "", saved: false }));
  const asked: Array<Record<string, unknown>> = [];
  const waiting: Array<(state: string) => void> = [];
  let reads = 0;
  const jobs = usePageJobs({
    readPageJobs: async () => ({ readId: `r${++reads}`, jobs: listed }),
    savePageJobs: (input: { urls: string[] }) => {
      asked.push(input);
      return new Promise((done) => { waiting.push((state) => done({ items: [{ url: input.urls[0]!, state }], reason: "网页已不存在" })); });
    },
  } as unknown as BrowserJobsShellApi, () => tab.value);
  await jobs.toggle();
  jobs.ticked.value = listed.map(({ url }) => url);
  const saving = jobs.saveChosen();
  await jobs.toggle();
  await jobs.toggle();
  assert.equal(jobs.progress.value?.total, 3);
  await jobs.saveChosen();
  assert.equal(asked.length, 2, "the same list is not begun twice");
  await jobs.toggle();
  waiting[0]!("failed");
  waiting[1]!("saved");
  await new Promise((done) => setImmediate(done));
  waiting[2]!("saved");
  await saving;
  tab.value = { ...tab.value, url: "https://jobs.example/other" };
  await nextTick();
  await jobs.toggle();
  assert.deepEqual(jobs.failures.value.map(({ title }) => title), ["Job 1"]);
  assert.deepEqual(jobs.message.value, { text: "已保存 2 个。 1 个没有存上：网页已不存在", failed: true });
  const retried = jobs.retry();
  assert.deepEqual(asked[3], { readId: "r1", urls: [listed[0]!.url], fresh: false, again: true });
  waiting[3]!("saved");
  await retried;
  assert.deepEqual(jobs.failures.value, []);
});

test("stopping ends the pages opened in the background, and they count as left out, not as failed", async () => {
  const listed = ["1", "2", "3"].map((id) => ({ url: `https://jobs.example/${id}`, title: `Job ${id}`, facts: "", saved: false }));
  const waiting: Array<() => void> = [];
  let stops = 0;
  const jobs = usePageJobs({
    readPageJobs: async () => ({ readId: "r", jobs: listed }),
    savePageJobs: ({ urls: [url] }: { urls: string[] }) => new Promise((done) => {
      waiting.push(() => done({ items: [{ url: url!, state: "failed" }], reason: "已取消读取" }));
    }),
    stopPageReads: async () => { stops += 1; for (const answer of waiting.splice(0)) answer(); },
  } as unknown as BrowserJobsShellApi, () => ({ id: "t", url: "https://jobs.example/list" } as BrowserTabState));
  await jobs.toggle();
  jobs.ticked.value = listed.map(({ url }) => url);
  const saving = jobs.saveChosen();
  jobs.stop();
  await saving;
  assert.equal(stops, 1);
  assert.deepEqual(jobs.failures.value, []);
  assert.deepEqual(jobs.message.value, { text: "已停下，还有 3 个没有存。", failed: false });
});
