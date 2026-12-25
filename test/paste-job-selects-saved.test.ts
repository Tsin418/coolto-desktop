import assert from "node:assert/strict";
import test from "node:test";
import { ref } from "vue";

import { loadComponent, mountSfc, registerSfc, settle, stub } from "./support/tracker-sfc.js";

registerSfc(["PasteJobHost"]);
(globalThis as any).Element = class {};
const listeners = new Map<string, (event: unknown) => void>();
/** What is open over the page, by its class. */
let open: string[] = [];
const dialogs = () => open.map((name) => ({ matches: (selector: string) => selector === `.${name}` }));
(globalThis as any).document = { querySelector: () => dialogs()[0] ?? null, querySelectorAll: dialogs };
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

test("the panel that applies for one job after another takes a pasted job; a dialog with its own text does not", async () => {
  const Host = await loadComponent("PasteJobHost", "paste-job");
  const went: string[] = [];
  const view = mountSfc(Host, { shell: {
    activeView: ref("application_tracker"), jobsSaved: () => undefined,
    closeApply: () => went.push("panel closed"), openAsset: (_kind: string, id: string) => went.push(id),
  } });
  const paste = async () => {
    let taken = false;
    listeners.get("paste")!({
      defaultPrevented: false, target: null, preventDefault: () => { taken = true; },
      clipboardData: { getData: () => "数据分析师\n岗位职责：\n负责业务指标体系的搭建与日常监控，针对增长问题做专题分析。\n任职要求：\n熟练使用 SQL 和 Python。", files: [] },
    });
    await settle();
    return taken;
  };
  open = ["apply-sheet", "record-dialog"];
  assert.equal(await paste(), false);
  open = ["apply-sheet"];
  assert.equal(await paste(), true);
  assert.match(stub("JobRepositoryJdDialog").seed.rawText, /数据分析师/u);
  stub("JobRepositoryJdDialog").onSave({ title: "数据分析师", company: "北斗数据", rawText: "熟悉 SQL" }, []);
  await settle();
  assert.deepEqual(went, [], "the panel stays where it is");
  view.root.byTag("button").find((node) => node.text.trim() === "查看")!.props.onClick();
  assert.deepEqual(went, ["panel closed", "jd-new"]);
  open = [];
  view.unmount();
});
