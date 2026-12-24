import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";

import "vue";

const calls: string[] = [];
let shown: "shown" | "unsure" | "none" = "none";
(globalThis as any).document = { documentElement: { classList: { contains: () => false } } };
(globalThis as any).window = { coolto: {
  aiProvider: { get: async () => undefined },
  browser: {
    showFormTab: async () => shown,
    fillOpenForm: async (jdId?: string) => { calls.push(`fill ${jdId}`); return "no_form"; },
  },
} };
const module_ = "../src/desktop/renderer/src/apply/use-apply-fill.js";
const { useApplyFill } = await import(module_) as any;

beforeEach(() => { calls.length = 0; });

async function fill(): Promise<string[]> {
  const said: string[] = [];
  const filler = useApplyFill({ openPage: async () => { calls.push("open"); }, say: (text: string) => said.push(text),
    job: () => ({ jdId: "jd-1", url: "https://hr.example/jobs/88" }) });
  assert.equal(await filler.fill(), true);
  return said;
}

test("a form that is open already is filled where it is; the job page is not opened again", async () => {
  shown = "shown";
  await fill();
  assert.deepEqual(calls, ["fill jd-1"]);
});

test("an uncertain form is shown, and the user decides with a button that is on screen", async () => {
  shown = "unsure";
  const said = await fill();
  assert.deepEqual(calls, []);
  assert.match(said.at(-1)!, /帮我填这张表/u);
});

test("on a job page the panel says filling starts by itself, and names no missing button", async () => {
  shown = "none";
  const said = await fill();
  assert.deepEqual(calls, ["open", "fill jd-1"]);
  assert.match(said.at(-1)!, /自动开始填/u);
  assert.doesNotMatch(said.join(""), /帮我填这张表/u);
});
