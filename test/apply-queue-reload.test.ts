// The place in a queue of applications lived in memory only: loading the page again dropped it.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test, { beforeEach } from "node:test";
import { ref } from "vue";

const shared = new URL("../src/desktop/shared/", import.meta.url);
registerHooks({
  resolve: (specifier, context, next) => next(specifier.startsWith("@desktop/")
    ? new URL(`${specifier.slice("@desktop/".length)}.ts`, shared).href : specifier, context),
});

const job = (id: string, over: Record<string, unknown> = {}) => ({
  id, title: "专员", company: id, targetRole: null, location: "北京", rawText: "", archived: false,
  createdAt: `2026-12-0${9 - "abcd".indexOf(id)}T00:00:00.000Z`, delivery: { deadline: null }, applications: [] as unknown[], ...over,
});
let jds = ["a", "b", "c", "d"].map((id) => job(id));
let readable = true;
let recorded: Record<string, string> = {};
const kept = new Map<string, string>();
(globalThis as any).window = {
  localStorage: {
    getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); },
    removeItem: (key: string) => { kept.delete(key); },
  },
  coolto: {
    jobAssets: { get: async () => {
      if (!readable) throw new Error("打不开");
      return { jds: structuredClone(jds), resumes: [], deliveryResumeFiles: [] };
    } },
    profile: { get: async () => ({}) },
    applications: { get: async (id: string) => {
      if (!recorded[id]) throw new Error("投递不存在");
      return { companyName: recorded[id] };
    } },
  },
};
const { useApplyQueue } = await import(new URL("../src/desktop/renderer/src/app/use-apply-queue.ts", import.meta.url).href);
/** The queue of a page that was just loaded, once it has read the jobs. */
const reload = async () => {
  const queue = useApplyQueue();
  await new Promise((resolve) => setTimeout(resolve, 0));
  return queue;
};

beforeEach(() => {
  jds = ["a", "b", "c", "d"].map((id) => job(id)); readable = true; recorded = { x: "星河科技" }; kept.clear();
});

test("after the page is loaded again the queue is where it was, with what it carried", async () => {
  const before = useApplyQueue();
  await before.start(["a", "b", "c", "d"]);
  await before.advance();
  before.carry({ way: "referral" });
  before.remember({ applicationId: "x", name: "星河科技" });
  assert.ok(![...kept.values()].some((value) => value.includes("星河科技")), "no company name on disk");
  const after = await reload();
  assert.equal(after.current(), "b");
  assert.deepEqual(after.state.value.ids, before.state.value!.ids);
  assert.deepEqual(after.state.value.carried, { way: "referral" });
  assert.deepEqual(after.state.value.last, { applicationId: "x", name: "星河科技" });
  assert.deepEqual([...after.state.value.reasons], [...before.state.value!.reasons]);
});

test("an application that cannot be read any more is not named", async () => {
  const before = useApplyQueue();
  await before.start(["a", "b"]);
  before.remember({ applicationId: "x", name: "星河科技" });
  recorded = {};
  const after = await reload();
  assert.equal(after.current(), "a");
  assert.equal(after.state.value.last, undefined);
});

test("jobs deleted or applied for meanwhile are passed over", async () => {
  const before = useApplyQueue();
  await before.start(["a", "b", "c", "d"]);
  await before.advance();
  jds = [job("b", { applications: [{}] }), job("d")];
  const after = await reload();
  assert.equal(after.current(), "d");
  assert.deepEqual(after.state.value.ids, ["b", "d"]);
});

test("a queue with nothing left, or one that was ended, does not come back", async () => {
  const before = useApplyQueue();
  await before.start(["a", "b"]);
  jds = [job("a", { applications: [{}] }), job("b", { archived: true })];
  assert.equal((await reload()).state.value, undefined);
  assert.equal(kept.size, 0);

  jds = ["a", "b"].map((id) => job(id));
  const second = useApplyQueue();
  await second.start(["a", "b"]);
  await second.finish();
  assert.equal(kept.size, 0);
});

test("jobs that cannot be read now do not throw the place away", async () => {
  await useApplyQueue().start(["a", "b"]);
  readable = false;
  assert.equal((await reload()).state.value, undefined);
  readable = true;
  assert.equal((await reload()).current(), "a");
});

test("a queue waits for the saved data to open at the start of the app", async () => {
  await useApplyQueue().start(["a", "b"]);
  readable = false;
  const opened = ref(false);
  const queue = useApplyQueue(undefined, opened);
  await new Promise((resolve) => setTimeout(resolve, 0));
  readable = true;
  opened.value = true;
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(queue.current(), "a");
});
