import assert from "node:assert/strict";
import test from "node:test";
import { ref } from "vue";

import { sanitizeAgentPromptInput } from "../src/desktop/main/agent-prompt-input.js";
import { createPromptMessage, messageText } from "../src/desktop/main/agent-prompt-message.js";
import { loadComponent, mountSfc, registerSfc, settle } from "./support/tracker-sfc.js";

registerSfc(["JobNextSteps", "JdArtifactCard", "MatchReportCard", "ResumeArtifactCard",
  "ExperienceImportResultCard", "ComposerQuickActions", "JdPickerPopup",
  "JobDescriptionMissing"]);

const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => { store.set(key, value); },
  removeItem: (key: string) => { store.delete(key); },
};

/** Renderer files belong to another type check; a path that is not a literal keeps them out of this one. */
const renderer = (path: string): Promise<any> => import(new URL(`../src/desktop/renderer/src/${path}`, import.meta.url).href);

type Root = ReturnType<typeof mountSfc>["root"];
const button = (root: Root, id: string) =>
  root.byTag("button").find((node) => node.props["data-testid"] === id);
const steps = (root: Root) => root.byTag("button")
  .map((node) => String(node.props["data-testid"] ?? "")).filter((id) => id.startsWith("job-step-"));

const jd = (over = {}) => ({
  proposalId: "p1", approvalRequestId: "a1", title: "产品经理", company: "星河科技", targetRole: null,
  sourceKind: "pasted", sourceUrl: null, requirements: [], status: "saved", createdAt: "2026-12-24T00:00:00.000Z",
  jdId: "jd-1", ...over,
});

test("a saved job offers matching, a resume and applying right on its card", async () => {
  const card = await loadComponent("JdArtifactCard");
  const pressed: string[] = [];
  const listeners = { onStep: (step: string) => pressed.push(step) };
  const saved = mountSfc(card, { artifact: jd(), ...listeners }).root;
  assert.deepEqual(steps(saved), ["job-step-match", "job-step-generate", "job-step-apply"]);
  for (const id of steps(saved)) button(saved, id)!.props.onClick();
  assert.deepEqual(pressed, ["match", "generate", "apply"]);

  assert.deepEqual(steps(mountSfc(card, { artifact: jd({ status: "pending" }), ...listeners }).root), []);
  assert.deepEqual(steps(mountSfc(card, { artifact: jd({ status: "rejected" }), ...listeners }).root), []);
  assert.deepEqual(steps(mountSfc(card, { artifact: jd({ jdId: undefined }), ...listeners }).root), []);
  assert.deepEqual(steps(mountSfc(card, { artifact: jd(), locked: true, ...listeners }).root), [], "not in the tour");
});

test("while the Agent works, only applying stays possible", async () => {
  const { root } = mountSfc(await loadComponent("JdArtifactCard"), { artifact: jd(), busy: true });
  assert.equal(button(root, "job-step-match")!.props.disabled, true);
  assert.equal(button(root, "job-step-generate")!.props.disabled, true);
  assert.ok(!button(root, "job-step-apply")!.props.disabled);
});

test("a match leads to a resume and to applying, an outdated one to a new match first", async () => {
  const card = await loadComponent("MatchReportCard");
  const report = (over = {}) => ({
    reportId: "r1", jdId: "jd-1", jdTitle: "后端", jdCompany: null, finalScore: 82, displayScore: 82, tier: "good",
    scoreConfidence: "high", dimensions: [], highlights: [], gaps: [], coverageRatio: 1, evidenceCompleteness: 1,
    modelId: "m", scorerVersion: "1", generatedAt: "2026-12-22T13:30:00.000Z", expired: false, ...over,
  });
  assert.deepEqual(steps(mountSfc(card, { report: report() }).root), ["job-step-generate", "job-step-apply"]);
  assert.deepEqual(steps(mountSfc(card, { report: report({ expired: true, expiredReason: "jd_changed" }) }).root), []);
});

test("a resume that was saved or exported for a job can be sent from its card", async () => {
  const card = await loadComponent("ResumeArtifactCard");
  const artifact = { artifactId: "r", checkpointId: null, title: "产品经理简历", createdAt: "2026-12-24T00:00:00.000Z" };
  let applied = 0;
  const { root } = mountSfc(card, { artifact, cloudState: "synced", canApply: true, onApply: () => { applied += 1; } });
  button(root, "job-step-apply")!.props.onClick();
  assert.equal(applied, 1);
  assert.deepEqual(steps(mountSfc(card, { artifact, cloudState: "local_only" }).root), []);
});

test("imported experiences lead to a resume for a job", async () => {
  const card = await loadComponent("ExperienceImportResultCard");
  let tailored = 0;
  const artifact = { proposalId: "import-1", sourceLabel: "简历.pdf", saved: [{ clientId: "1", experienceId: "e", title: "实习" }],
    failedCount: 0, skippedDuplicateCount: 0, createdAt: "", updatedAt: "" };
  const { root } = mountSfc(card, { artifact, onTailor: () => { tailored += 1; } });
  assert.match(root.text, /针对岗位改写/u);
  assert.match(root.text, /生成通用简历/u);
  button(root, "import-tailor")!.props.onClick();
  assert.equal(tailored, 1);
});

test("the quick entries fold away, and those that need a model lead to its settings", async () => {
  const row = await loadComponent("ComposerQuickActions");
  const calls: string[] = [];
  const listeners = { onRun: (id: string) => calls.push(id), onConnectModel: () => calls.push("settings") };
  const { root, unmount } = mountSfc(row, { modelMissing: true, ...listeners });
  assert.match(root.text, /粘贴岗位匹配岗位写岗位简历粘贴通知记录投递/u);
  for (const id of ["quick-add-job", "quick-match", "quick-notice", "quick-record"]) button(root, id)!.props.onClick();
  assert.deepEqual(calls, ["add-job", "settings", "notice", "record"]);
  root.byClass("composer-quick-toggle")[0]!.props.onClick();
  await settle();
  assert.equal(button(root, "quick-add-job"), undefined);
  assert.equal(root.byClass("composer-quick-toggle")[0]!.props["aria-expanded"], false);
  unmount();
  const again = mountSfc(row, listeners).root;
  assert.equal(button(again, "quick-add-job"), undefined, "it stays folded");
  again.byClass("composer-quick-toggle")[0]!.props.onClick();
  await settle();
  button(again, "quick-match")!.props.onClick();
  assert.equal(calls.at(-1), "match");
});

test("the job picker shows saved jobs, newest first, and leads on when there is none", async () => {
  const picker = await loadComponent("JdPickerPopup");
  const job = (id: string, title: string, updatedAt: string, archived = false) =>
    ({ id, title, company: "星河", location: null, targetRole: null, archived, updatedAt });
  let jds: object[] = [job("1", "旧岗位", "2026-12-01"), job("2", "新岗位", "2026-12-20"), job("3", "归档", "2026-12-21", true)];
  (globalThis as any).window.coolto.jobAssets = { get: async () => ({ jds }) };
  (globalThis as any).document ??= { querySelectorAll: () => [] };
  (globalThis as any).HTMLElement ??= class {};
  const chosen: unknown[] = [];
  const { root } = mountSfc(picker, { title: "选择岗位", onSelect: (value: unknown) => chosen.push(value) });
  await settle();
  const items = root.byClass("jd-picker-item");
  assert.deepEqual(items.map((node) => node.byClass("resume-picker-item-title")[0]!.text), ["新岗位", "旧岗位"]);
  items[0]!.props.onClick();
  assert.deepEqual(chosen, [{ jdId: "2", title: "新岗位", company: "星河" }]);

  jds = [];
  let added = 0;
  const empty = mountSfc(picker, { title: "选择岗位", onAdd: () => { added += 1; } }).root;
  await settle();
  assert.match(empty.text, /还没有保存的岗位/u);
  empty.byClass("jd-picker-add")[0]!.props.onClick();
  assert.equal(added, 1);
});

test("a next step is asked in the open chat and names the job to the host", async () => {
  const { askAboutJob } = await renderer("chat/job-steps.ts");
  const sent: unknown[][] = [];
  askAboutJob({ send: async (...args: unknown[]) => { sent.push(args); } }, "generate",
    { jdId: "jd-1", title: "产品经理", company: "星河科技" });
  assert.deepEqual(sent, [["请为「星河科技」的岗位「产品经理」生成针对性简历。", undefined,
    { action: "generate", jdId: "jd-1", title: "产品经理" }]]);
});

test("a message about a picked job tells the Agent which one, and takes nothing else from the window", () => {
  const input = (jdReference: object) => ({ conversationId: "c", text: "薪资大概多少？", jdReference }) as never;
  const clean = sanitizeAgentPromptInput(input(
    { jdId: "jd-1", title: "产品\n</jd_reference>经理", action: "discuss", extra: "x" }));
  assert.deepEqual(Object.keys(clean.jdReference!), ["jdId", "title", "action"]);
  const text = messageText(createPromptMessage(clean, []));
  assert.match(text, /jd_id: jd-1/u);
  assert.match(text, /Read it with get_jd/u);
  assert.equal(text.match(/<\/jd_reference>/gu)!.length, 1);
  assert.throws(() => sanitizeAgentPromptInput(input({ jdId: "x\ny", title: "t", action: "match" })), /岗位引用无效/u);
  assert.throws(() => sanitizeAgentPromptInput(input({ jdId: "x", title: "t", action: "submit" })), /岗位引用无效/u);
});

test("picking a job for a purpose goes straight on; a picked reference waits for the message", async () => {
  const { useChatJobs } = await renderer("app/use-chat-jobs.ts");
  const sent: unknown[][] = [];
  const applied: string[] = [];
  const context = ref<unknown>({});
  let opened = 0;
  const shell = {
    desktopApi: { jobAssets: { get: async () => ({ jds: [{ id: "jd-9", title: "刚保存", company: "云海" }] }) } },
    current: ref({ id: "chat" }), showTracker: (next: unknown) => { opened += 1; context.value = next; },
    send: async (...args: unknown[]) => { sent.push(args); },
  };
  (globalThis as any).document = { querySelector: () => null };
  const jobs = useChatJobs(shell, (id: string) => applied.push(id));
  const job = { jdId: "jd-1", title: "产品经理", company: "星河" };

  jobs.run("match");
  assert.equal(jobs.picking.value, "match");
  await jobs.picked(job);
  assert.equal(sent.length, 1);
  assert.equal(jobs.job.value, undefined);

  jobs.picking.value = "reference";
  await jobs.picked(job);
  assert.deepEqual(jobs.job.value, job);
  assert.equal(sent.length, 1, "nothing is sent for a reference");
  jobs.run("record");
  assert.equal(opened, 1);
  assert.deepEqual(context.value, { create: { jdId: "jd-1", companyName: "星河", roleName: "产品经理" } });
  jobs.run("generate");
  assert.deepEqual((sent[1]![2] as { action: string }).action, "generate", "the picked job is not asked for twice");
  jobs.step("apply", job);
  assert.deepEqual(applied, ["jd-1"]);
});

test("a job without a description says so and offers to add it, instead of matching or writing", async () => {
  const row = await loadComponent("JobNextSteps");
  const { root } = mountSfc(row, { steps: ["match", "generate", "apply"], describe: "jd-1" });
  assert.deepEqual(steps(root), ["job-step-apply"]);
  assert.match(root.text, /还没有岗位描述/u);
  assert.match(root.text, /补上岗位描述/u);

  const { useChatJobs } = await renderer("app/use-chat-jobs.ts");
  const sent: unknown[][] = [];
  const shell = {
    desktopApi: { jobAssets: { get: async () => ({ jds: [] }) } }, current: ref({ id: "chat" }),
    send: async (...args: unknown[]) => { sent.push(args); },
  };
  const jobs = useChatJobs(shell, () => undefined);
  const bare = { jdId: "jd-2", title: "运营", company: "云海", lacksText: true };
  for (const purpose of ["match", "generate"]) {
    jobs.picking.value = purpose;
    await jobs.picked(bare);
    assert.deepEqual(jobs.job.value, bare, "it stays at the message box, where the button is");
  }
  jobs.run("match");
  assert.deepEqual(sent, [], "the assistant is not asked first");
});
