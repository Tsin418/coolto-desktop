import assert from "node:assert/strict";
import test from "node:test";
import { effectScope, ref } from "vue";

let opening: (url: string) => void = () => undefined;
const waiting = new Map<string, (error: Error) => void>();
let stops = 0;
(globalThis as Record<string, unknown>).window = { coolto: { jobAssets: {
  get: async () => ({ jds: [] }),
  onJobPageOpening: (listener: (url: string) => void) => { opening = listener; return () => undefined; },
  stopReadingJobPages: async () => { stops += 1; for (const fail of waiting.values()) fail(new Error("已取消读取")); waiting.clear(); },
  readJobPage: (url: string) => new Promise((_resolve, reject) => { waiting.set(url, reject); }),
} } };

// Written for the bundler, which the type check of the tests does not follow.
const load = (name: string): Promise<any> => import(`../src/desktop/renderer/src/job-assets/${name}.js`);
const [{ useJdLinks }, { useJdSource }, { emptyJdForm }] = await Promise.all([load("use-jd-links"), load("use-jd-source"), load("jd-form")]);
const tick = () => new Promise((resolve) => setImmediate(resolve));

test("the list says which link is opened in the background; cancel leaves the links to be read again", async () => {
  const links = ["https://a.example/1", "https://a.example/2", "https://a.example/3"];
  const list = effectScope().run(() => useJdLinks(() => links, () => undefined))!;
  const done = list.read();
  await tick();
  opening(links[0]!);
  assert.deepEqual([...list.opening.value], [links[0]]);
  list.cancel();
  await done;
  assert.deepEqual(list.rows.value.map((row: any) => [row.state, row.reason]), [["waiting", undefined], ["waiting", undefined], ["waiting", undefined]]);
  assert.equal(list.waiting.value.length, 3);
  assert.equal(list.opening.value.size, 0);
});

test("one link says what is going on, and cancel or closing the dialog stops the reading", async () => {
  const scope = effectScope();
  const form = ref({ ...emptyJdForm(), rawText: "https://a.example/9" });
  const source = scope.run(() => useJdSource(form, new Set(), true))!;
  const read = source.read("https://a.example/9");
  await tick();
  opening("https://a.example/9");
  assert.match(source.notice.value!, /后台打开/u);
  source.cancel();
  await read;
  assert.equal(source.notice.value, undefined);
  assert.equal(source.failedLink.value, undefined);
  assert.equal(source.reading.value, false);
  const before = stops;
  void source.read("https://a.example/9");
  await tick();
  scope.stop();
  assert.equal(stops, before + 1);
});

test("a full box drops the job that was cut off, and says where to paste again", async () => {
  const names = ["产品经理", "后端开发工程师", "数据分析师", "测试工程师"];
  const job = (n: number) => `${names[n % 4]}\n公司：第${n}号科技\n岗位职责：\n${"- 负责产品规划和落地，跟进研发与测试\n".repeat(40)}任职要求：\n- 三年以上产品经验\n`;
  const text = Array.from({ length: 80 }, (_, index) => job(index + 1)).join("\n").slice(0, 50_000);
  const read = (rawText: string) => effectScope().run(() => useJdSource(ref({ ...emptyJdForm(), rawText }), new Set(), true))!;
  const full = read(text);
  const last = Number(/第(\d+)号(?!.*号科技)/su.exec(text)![1]);
  assert.equal(full.choices.value.length, last - 1);
  const again = new RegExp(`“${names[last % 4]}”起没有读全`, "u");
  assert.match(full.notice.value!, again);
  await full.choose(0);
  assert.match(full.notice.value!, again, "also with one of them open");
  full.forget();
  assert.doesNotMatch(full.notice.value ?? "", /没有读全/u);
  const short = read(text.slice(0, 20_000));
  assert.doesNotMatch(short.notice.value!, /没有读全/u);
});
