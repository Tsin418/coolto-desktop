import assert from "node:assert/strict";
import test from "node:test";
import { nextTick, ref } from "vue";

import { loadComponent, mountSfc, registerSfc, settle } from "./support/tracker-sfc.js";

registerSfc(["EmptyState"]);
let file: { id: string; title: string } | null = null;
(globalThis as unknown as { window: unknown }).window = { coolto: {
  deliveryResumeFiles: { importFile: async () => { if (!file) throw new Error("Error invoking remote method 'x': Error: 文件打不开"); return file; } },
} };
const renderer = "../src/desktop/renderer/src/";
const { useHomeActions } = await import(`${renderer}app/home-actions.js`);
const { STAGE_SUGGESTIONS } = await import(`${renderer}app/empty-state-suggestions.js`);
const { takeAddJobRequest } = await import(`${renderer}job-assets/add-job-request.js`);
const { onOpenSettings, takeContinuation } = await import(`${renderer}settings/open-settings.js`);

function home(chosen?: "file" | "picture") {
  const calls: string[] = [];
  const trackerContext = ref<Record<string, unknown>>({});
  const current = ref({ id: "chat-1" });
  const actions = useHomeActions({
    current,
    conversationAttachment: { select: async () => chosen, attachment: ref({ filename: "简历.pdf" }) },
    showFindJobs: (tab: string) => calls.push(`jobs ${tab}`),
    showTracker: (context: Record<string, unknown>) => { trackerContext.value = context; calls.push("tracker"); },
    openApply: (id: string) => calls.push(`apply ${id}`),
    send: async (text: string) => { calls.push(`send ${text.slice(0, 8)}`); },
    startJdAction: async (...request: unknown[]) => { calls.push(request.join(" ")); },
    toggleBrowser: () => calls.push("browser"),
  }, { nextJob: () => ({ id: "jd-1", title: "前端工程师" }), refresh: async () => { calls.push("refresh"); } });
  return { ...actions, calls, current, trackerContext };
}

test("without a model the page offers what works without one", async () => {
  const opened: string[] = [];
  const stop = onOpenSettings((section: string) => opened.push(section));
  assert.deepEqual(STAGE_SUGGESTIONS.ai_setup.map(({ action }: { action: string }) => action),
    ["connectModel", "saveDeliveryResume", "addJob", "recordApplication", "openBrowser"]);
  const { run, calls, trackerContext } = home();
  await run("connectModel");
  assert.deepEqual(opened, ["ai"]);
  assert.equal(typeof takeContinuation(), "function", "the settings close by themselves afterwards");
  await run("addJob");
  assert.equal(takeAddJobRequest(), true);
  assert.equal(takeAddJobRequest(), false, "the form opens once");
  await run("recordApplication");
  assert.deepEqual(trackerContext.value, { create: {} }, "the form is open, not only the page");
  await run("openBrowser");
  assert.deepEqual(calls, ["jobs mine", "tracker", "browser"]);
  stop();
});

test("someone with a resume can go on with the file as it is", async () => {
  assert.equal(STAGE_SUGGESTIONS.experience_intake[1].action, "saveDeliveryResume", "beside the upload that also sorts it");
  const { run, calls, current, notice } = home();
  await run("saveDeliveryResume");
  assert.deepEqual(notice.value, { text: "文件打不开", failed: true });
  file = { id: "f", title: "我的简历" };
  await run("saveDeliveryResume");
  assert.deepEqual([notice.value.failed, calls], [false, ["refresh"]]);
  assert.match(notice.value.text, /《我的简历》/u);
  current.value = { id: "chat-2" };
  await nextTick();
  assert.equal(notice.value, undefined, "it is not repeated above the next chat");
});

test("choosing the resume to sort sends it; a cancelled choice sends nothing", async () => {
  const chosen = home("file");
  await chosen.run("importExperience");
  assert.deepEqual(chosen.calls, ["send 请把这份材料尽可"]);
  const cancelled = home();
  await cancelled.run("importExperience");
  assert.deepEqual(cancelled.calls, []);
  const picture = home("picture");
  await picture.run("importExperience");
  assert.deepEqual(picture.calls, [], "text read from a picture is looked at first");
});

test("the button to apply names the job and leads to it", async () => {
  const actions: string[] = [];
  const { root } = mountSfc(await loadComponent("EmptyState"), {
    stage: "application", jobTitle: "前端工程师", onAction: (action: string) => actions.push(action) });
  await settle();
  const button = root.byTag("button")[0]!;
  assert.equal(button.text, "投递“前端工程师”");
  button.props.onClick();
  assert.deepEqual(actions, ["applyJob"]);
  const { run, calls } = home();
  await run("applyJob");
  assert.deepEqual(calls, ["apply jd-1"], "the panel with everything for one application");
});

test("a job without a resume gets one with one press", async () => {
  const { root } = mountSfc(await loadComponent("EmptyState"), { stage: "job_resume", jobTitle: "前端工程师" });
  await settle();
  assert.equal(root.byTag("button")[0]!.text, "为“前端工程师”写一份简历");
  assert.equal(STAGE_SUGGESTIONS.job_resume[0].action, "writeResume");
  const { run, calls } = home();
  await run("writeResume");
  assert.deepEqual(calls.map((call: string) => call.trim()), ["generate jd-1 前端工程师"]);
});

test("on an ordinary day the first card is for a new job", () => {
  assert.match(STAGE_SUGGESTIONS.active_search[0].title, /^粘贴岗位/u);
});
