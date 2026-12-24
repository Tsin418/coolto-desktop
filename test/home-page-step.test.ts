import assert from "node:assert/strict";
import test from "node:test";
import { ref } from "vue";

import { mountComposable, settle } from "./support/renderer-mount.js";

const answers: Array<(provider: unknown) => void> = [];
const counts = { experiences: 0, files: 1 };
let broken = false;
let changed: () => void = () => undefined;
(globalThis as unknown as { window: unknown }).window = { coolto: {
  aiProvider: { get: () => new Promise((resolve) => { answers.push(resolve); }) },
  data: { onChanged: (listener: () => void) => { changed = listener; return () => undefined; } },
  experiences: { search: async () => ({ items: Array(counts.experiences).fill({}) }) },
  applications: { references: async () => { if (broken) throw new Error("busy"); return { jds: [], resumes: [] }; }, list: async () => ({ items: [] }) },
  library: { list: async () => [] },
  deliveryResumeFiles: { list: async () => Array(counts.files).fill({}) },
} };
const { useEmptyStateStages } = await import("../src/desktop/renderer/src/app/use-empty-state-stages.js" as string);
const provider = (hasApiKey: boolean) => ({ baseUrl: "https://api.deepseek.com", modelId: "m", hasApiKey });
const answer = async (index: number, hasApiKey = true) => { answers[index]!(provider(hasApiKey)); await settle(); };

test("the home page shows no cards of a step nobody is at, and the latest answer wins", async () => {
  answers.length = 0;
  const { result, unmount } = mountComposable(() => useEmptyStateStages()) as { result: any; unmount(): void };
  await settle();
  assert.equal(result.stage.value, undefined, "nothing is known yet");
  void result.refresh();
  await settle();
  await answer(1);
  assert.equal(result.stage.value, "job_target");
  await answer(0, false);
  assert.equal(result.stage.value, "job_target", "the older answer came later");
  broken = true;
  void result.refresh();
  await settle();
  await answer(2);
  assert.equal(result.stage.value, "job_target", "one failed look does not send the user back to the start");
  broken = false;
  unmount();
});

// "上传简历" ran as a chat; the next empty chat still said "先放一份你的简历".
test("what the last chat saved counts when the next one begins, and while an empty one is open", async () => {
  Object.assign(counts, { experiences: 0, files: 0 });
  answers.length = 0;
  const empty = ref(true);
  const { result, unmount } = mountComposable(() => useEmptyStateStages(() => empty.value)) as { result: any; unmount(): void };
  await settle();
  await answer(0);
  assert.equal(result.stage.value, "experience_intake");
  empty.value = false;
  counts.experiences = 3;
  changed();
  await new Promise((resolve) => setTimeout(resolve, 350));
  assert.equal(answers.length, 1, "nobody looks at the page now");
  empty.value = true;
  await settle();
  assert.equal(result.stage.value, undefined, "the old step does not flash up");
  await answer(1);
  assert.equal(result.stage.value, "general_resume");
  counts.files = 1;
  changed();
  await new Promise((resolve) => setTimeout(resolve, 350));
  await answer(2);
  assert.equal(result.stage.value, "job_target");
  unmount();
});
