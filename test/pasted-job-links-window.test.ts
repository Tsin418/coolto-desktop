import assert from "node:assert/strict";
import test from "node:test";
import { effectScope, nextTick, ref } from "vue";

const executed: string[] = [];
const titles: Record<string, string> = { "https://a.example/1": "后端", "https://a.example/2": "", "https://a.example/4": "测试" };
(globalThis as Record<string, unknown>).window = { coolto: { jobAssets: {
  get: async () => ({ jds: [{ sourceUrl: "https://a.example/4" }] }),
  readJobPage: async (url: string) => {
    if (url.endsWith("/3")) throw new Error("这个页面打不开");
    return { sourceUrl: url, title: titles[url], company: "星河", location: "", rawText: "正文", required: [], preferred: [] };
  },
  // The window sends it to the app, which refuses anything that cannot be copied.
  prepareJdCreate: async (input: { sourceUrl: string }) => structuredClone({ id: structuredClone(input).sourceUrl, duplicate: null }),
  executeJdProposal: async (id: string) => { executed.push(id); return { jdId: id }; },
} } };

// Written for the bundler, which the type check of the tests does not follow.
const load = (name: string): Promise<any> => import(`../src/desktop/renderer/src/job-assets/${name}.js`);
const { useJdLinks } = await load("use-jd-links");

test("pasted links are read one by one; the unread say why, and the ticked are saved together", async () => {
  const links = ref(["1", "2", "3", "4"].map((id) => `https://a.example/${id}`));
  let saved = 0;
  const list = effectScope().run(() => useJdLinks(() => links.value, () => { saved += 1; }))!;
  await list.read();
  assert.deepEqual(list.rows.value.map((row: any) => row.state), ["read", "unread", "unread", "known"]);
  assert.match(list.rows.value[1].reason, /岗位名称/u);
  assert.match(list.rows.value[2].reason, /打不开/u);
  assert.equal(list.chosen.value.length, 1);
  await list.save();
  assert.deepEqual(executed, ["https://a.example/1"]);
  assert.equal(list.rows.value[0].state, "saved");
  assert.equal(saved, 1);
  links.value = links.value.slice(0, 2);
  await nextTick();
  assert.equal(list.rows.value[0].state, "saved");
});

test("another paste reads the new links by itself, also while others are being read, and leaves the failed alone", async () => {
  const links = ref(["1", "3"].map((id) => `https://a.example/${id}`));
  const list = effectScope().run(() => useJdLinks(() => links.value, () => undefined))!;
  const first = list.read(true);
  links.value = [...links.value, "https://a.example/4"];
  await nextTick();
  void list.read(true);
  await first;
  assert.deepEqual(list.rows.value.map((row: any) => row.state), ["read", "unread", "known"]);
  const reason = list.rows.value[1].reason;
  list.rows.value[1].reason = "tried before";
  await list.read(true);
  assert.equal(list.rows.value[1].reason, "tried before");
  await list.read();
  assert.equal(list.rows.value[1].reason, reason);
});
