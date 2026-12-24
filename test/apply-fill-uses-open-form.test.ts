import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";

import "vue";

import { mountComposable } from "./support/renderer-mount.js";

const calls: string[] = [];
let shown: "shown" | "unsure" | "none" = "none";
let started = "no_form";
(globalThis as any).document = { documentElement: { classList: { contains: () => false } } };
(globalThis as any).window = { coolto: {
  aiProvider: { get: async () => undefined },
  browser: {
    showFormTab: async () => shown,
    fillOpenForm: async (jdId?: string) => { calls.push(`fill ${jdId}`); return started; },
    stopFormWait: async (jdId: string) => { calls.push(`stop ${jdId}`); },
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

test("closing the panel, or going to another job, ends what would start by itself later", async () => {
  shown = "none";
  const panel = (openPage: () => Promise<void>) => mountComposable(() => useApplyFill({ openPage, say: () => undefined,
    job: () => ({ jdId: "jd-1", url: "https://hr.example/jobs/88" }) })) as any;
  const waiting = panel(async () => undefined);
  await waiting.result.fill();
  waiting.unmount();
  assert.deepEqual(calls.splice(0), ["fill jd-1", "stop jd-1"]);
  // Closed while the page was still being opened: the filling is not even asked for.
  const early = panel(async () => { early.unmount(); });
  assert.equal(await early.result.fill(), false);
  assert.deepEqual(calls, ["stop jd-1"]);
});

test("a form on another site: the panel names the button that is on screen there", async () => {
  shown = "none";
  started = "other_site";
  try { assert.match((await fill()).at(-1)!, /另一个网站.*帮我填这张表/u); } finally { started = "no_form"; }
});
