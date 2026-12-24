import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { nextTick, ref } from "vue";

const shared = new URL("../src/desktop/shared/", import.meta.url);
registerHooks({
  resolve: (specifier, context, next) => next(specifier.startsWith("@desktop/")
    ? new URL(`${specifier.slice("@desktop/".length)}.ts`, shared).href : specifier, context),
});
// Computed paths: the Node type check does not know the renderer's aliases.
const load = (name: string) => import(
  new URL(`../src/desktop/renderer/src/${name}`, import.meta.url).href);
const { usePages } = await load("app/use-pages.ts");
const { useJobFlowNavigation } = await load("app/use-job-flow-navigation.ts");
const { useApplyPanel } = await load("app/use-apply-panel.ts");
const { useChatGate } = await load("app/use-chat-gate.ts");
const { useRepositoryNavigation } = await load("job-assets/use-repository-navigation.ts");
const { defaultJobRepositoryNavigation } = await load("job-assets/job-repository-navigation.ts");

function shell() {
  const left: string[] = [];
  const pages = usePages(() => { left.push("chat"); });
  return { left, pages, flow: useJobFlowNavigation(pages) };
}

test("the resume of an application opens that resume, not the first one of the list", () => {
  const { flow, pages } = shell();
  flow.openAsset("resume", "r-2");
  assert.deepEqual([pages.activeView.value, pages.materialsTab.value], ["materials", "resumes"]);
  // The list names a saved resume by its entry; the id alone matched none, and the first was shown.
  assert.equal(flow.repositoryNavigation.value.resumes.selectedResumeId, "cloud:r-2");
  flow.openAsset("resume", "delivery:f-1");
  assert.equal(flow.repositoryNavigation.value.resumes.selectedResumeId, "delivery:f-1");
});

test("jobs and resumes keep their own search, and the applications lead back to the right one", () => {
  const { flow, pages } = shell();
  pages.showMaterials("resumes");
  flow.updateRepositoryNavigation({ ...defaultJobRepositoryNavigation("resumes"), query: "后端" });
  flow.updateRepositoryNavigation({ ...defaultJobRepositoryNavigation("jobs"), query: "上海" });
  assert.equal(flow.repositoryNavigation.value.resumes.query, "后端");

  flow.openRepositoryTracker("resumes", { kind: "resume", id: "r-1", title: "简历" });
  assert.equal(pages.activeView.value, "tracker");
  flow.closeTracker();
  assert.deepEqual([pages.activeView.value, pages.materialsTab.value], ["materials", "resumes"]);
  assert.equal(flow.repositoryNavigation.value.resumes.query, "后端");

  flow.openRepositoryTracker("jobs", undefined, { jdId: "jd-1" });
  flow.closeTracker();
  assert.deepEqual([pages.activeView.value, pages.findJobsTab.value], ["find_jobs", "mine"]);
  assert.equal(flow.repositoryNavigation.value.jobs.query, "上海");
});

test("a job saved from a search is selected in the list, and the search stays open", () => {
  const { flow, pages } = shell();
  pages.showFindJobs("search");
  const visit = flow.repositoryVisit.value;
  flow.jobsSaved(["jd-9", "jd-8"]);
  assert.equal(pages.findJobsTab.value, "search");
  assert.equal(flow.repositoryNavigation.value.jobs.selectedJdId, "jd-9");
  assert.notEqual(flow.repositoryVisit.value, visit, "an open list starts again at the job");
});

test("an archived job opened from elsewhere is shown, not the first job in its place", () => {
  const snapshot = ref({ jds: [] as unknown[], resumes: [], deliveryResumeFiles: [] });
  const job = (id: string, archived: boolean) => ({ id, title: id, company: null, targetRole: null,
    location: null, rawText: "", archived, updatedAt: "2026-12-01", createdAt: "2026-12-01" });
  const list = useRepositoryNavigation(
    { ...defaultJobRepositoryNavigation("jobs"), selectedJdId: "old" }, snapshot, () => undefined);
  snapshot.value = { jds: [job("new", false), job("old", true)], resumes: [], deliveryResumeFiles: [] };
  assert.equal(list.jobFilter.value, "archived");
  assert.deepEqual(list.jds.value.map(({ id }: { id: string }) => id), ["old"]);
  // Later changes of the data leave the filter to the user.
  list.jobFilter.value = "";
  snapshot.value = { ...snapshot.value };
  assert.equal(list.jobFilter.value, "");
});

test("the apply panel closes once the application is recorded or a chat about it opened", async () => {
  const shown: unknown[] = [];
  let free = false;
  const panel = useApplyPanel({
    showTracker: (context: unknown) => { shown.push(context); },
    startJdAction: async () => free,
    queue: { current: () => undefined, dismissSummary: () => undefined },
  });
  panel.openApply("jd-1");
  await panel.startChatFromApply("generate", "jd-1", "后端工程师");
  assert.equal(panel.applyingJobId.value, "jd-1", "it stays while no chat can open");
  free = true;
  await panel.startChatFromApply("generate", "jd-1", "后端工程师");
  assert.equal(panel.applyingJobId.value, undefined);

  // Recording no longer leaves the page: the user was working there. The record is offered instead.
  panel.openApply("jd-2");
  await panel.applicationRecorded("app-1", "星河");
  assert.equal(panel.applyingJobId.value, undefined);
  assert.deepEqual(shown, []);
  assert.deepEqual(panel.recordedApplication.value, { applicationId: "app-1", name: "星河" });
  panel.showRecorded("app-1");
  assert.equal(panel.recordedApplication.value, undefined);
  panel.recordFromApply({ jdId: "jd-2" });
  assert.deepEqual(shown, [{ applicationId: "app-1" }, { create: { jdId: "jd-2" } }]);
});

test("a refused chat says why until the answer is done or another page is opened", async () => {
  const running = ref(true);
  const runError = ref<string>();
  const activeView = ref("today");
  const gate = useChatGate(running, runError, activeView);
  assert.equal(gate.chatFree(), false);
  assert.equal(gate.chatBusy.value, true);
  running.value = false;
  await nextTick();
  assert.equal(gate.chatBusy.value, false);
  assert.equal(gate.chatFree(), true);

  // The chat shows its own errors; on another page they were out of sight.
  gate.reportError("文件读取失败");
  assert.deepEqual([gate.pageError.value, runError.value], ["文件读取失败", undefined]);
  activeView.value = "chat";
  await nextTick();
  assert.equal(gate.pageError.value, undefined);
  gate.reportError("文件读取失败");
  assert.equal(runError.value, "文件读取失败");
});
