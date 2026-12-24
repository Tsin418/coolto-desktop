import assert from "node:assert/strict";
import test from "node:test";
import { ref } from "vue";

import { loadComponent, mountSfc, registerSfc, settle, stub } from "./support/tracker-sfc.js";

registerSfc(["PasteJobHost"]);
(globalThis as any).Element = class {};
const listeners = new Map<string, (event: unknown) => void>();
(globalThis as any).document = { querySelector: () => null, querySelectorAll: () => [] };
(globalThis as any).window = {
  addEventListener: (name: string, listener: (event: unknown) => void) => listeners.set(name, listener),
  removeEventListener: (name: string) => listeners.delete(name),
  coolto: { jobAssets: {
    pastedSource: async () => null,
    prepareJdCreate: async () => ({ id: "p-1" }),
    executeJdProposal: async () => ({ jdId: "jd-new" }),
  } },
};

test("a job pasted on the list of my jobs is the one chosen there once it is saved", async () => {
  const Host = await loadComponent("PasteJobHost", "paste-job");
  const chosen: string[][] = [];
  const view = mountSfc(Host, { shell: {
    activeView: ref("find_jobs"), findJobsTab: ref("mine"),
    jobsSaved: (ids: string[]) => chosen.push(ids), openAsset: () => undefined,
  } });
  listeners.get("paste")!({
    defaultPrevented: false, target: null, preventDefault: () => undefined,
    clipboardData: { getData: () => "数据分析师\n岗位职责：\n负责业务指标体系的搭建与日常监控，针对增长问题做专题分析。\n任职要求：\n熟练使用 SQL 和 Python。", files: [] },
  });
  await settle();
  stub("JobRepositoryJdDialog").onSave({ title: "数据分析师", company: "北斗数据", rawText: "熟悉 SQL" }, []);
  await settle();
  assert.deepEqual(chosen, [["jd-new"]]);
  view.unmount();
});
