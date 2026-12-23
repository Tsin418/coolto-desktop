import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";

// Text typed while the host fits the page is not in the host's answer. The page is redrawn from
// that answer, so the typed text must be saved first and the draft that has both shown.
let host = { text: "old", revision: 1, fitted: false };
let refuse = false;
let fitInFlight: Promise<void> | undefined;
let finishFit!: () => void;
const detail = () => ({
  artifactId: "a", revision: host.revision, structure: { layout_tuning: {}, fitted: host.fitted },
  text: host.text, pendingChange: null,
}) as any;
(globalThis as any).window = { coolto: { resumeDrafts: {
  list: async () => [],
  get: async () => detail(),
  // As the real host: one change of a draft at a time, a second one is refused, not queued.
  edit: async (input: { text: string }) => {
    if (fitInFlight) throw new Error("当前简历正在执行其他操作，请稍候再试");
    if (refuse) throw new Error("简历内容不能为空");
    host = { ...host, text: input.text, revision: host.revision + 1 };
    return detail();
  },
  fitToPage: () => {
    let release!: () => void;
    fitInFlight = new Promise<void>((resolve) => { release = resolve; });
    return new Promise((resolve) => {
      finishFit = () => {
        host = { ...host, fitted: true, revision: host.revision + 1 };
        const answer = detail();
        fitInFlight = undefined;
        release();
        resolve(answer);
      };
    });
  },
} } };
const { useResumeWorkspace } = await import(
  new URL("../src/desktop/renderer/src/resume-workspace/use-resume-workspace.ts", import.meta.url).href
) as any;
const pause = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const typed = { artifactId: "a", target: { type: "bullet", bulletId: "b1" }, text: "typed during fit" };

async function typeWhileFitting(wait: number) {
  const workspace = useResumeWorkspace();
  await workspace.openDraft("a");
  const before = workspace.activeDraft.value;
  const fitting = workspace.lineSpacing.fit();
  await pause(20);
  workspace.autosave(typed);
  await pause(wait);
  finishFit();
  await fitting;
  return { workspace, before };
}

beforeEach(() => {
  host = { text: "old", revision: 1, fitted: false };
  refuse = false;
});

test("a line typed just before the fit finishes is on the fitted page", async () => {
  const { workspace } = await typeWhileFitting(0);
  assert.equal(host.text, "typed during fit");
  assert.equal(workspace.activeDraft.value.text, "typed during fit");
  assert.equal(workspace.activeDraft.value.structure.fitted, true);
  assert.equal(workspace.localSaveState.value, "saved");
});

test("a line whose autosave was sent during the fit is on the fitted page", async () => {
  const { workspace } = await typeWhileFitting(1000);
  assert.equal(workspace.activeDraft.value.text, "typed during fit");
  assert.equal(workspace.activeDraft.value.structure.fitted, true);
});

test("a line committed with Enter during the fit is saved and shown, without a complaint", async () => {
  const workspace = useResumeWorkspace();
  await workspace.openDraft("a");
  const fitting = workspace.lineSpacing.fit();
  await pause(20);
  workspace.autosave(typed);
  const committed = workspace.edit(typed);
  await pause(50);
  finishFit();
  await Promise.all([fitting, committed]);
  assert.equal(host.text, "typed during fit");
  assert.equal(workspace.activeDraft.value.text, "typed during fit");
  assert.equal(workspace.activeDraft.value.structure.fitted, true);
  assert.equal(workspace.error.value, undefined);
  assert.equal(workspace.localSaveState.value, "saved");
});

test("a typed line the host refuses stays on screen and is reported", async () => {
  refuse = true;
  const { workspace, before } = await typeWhileFitting(0);
  assert.equal(workspace.activeDraft.value, before, "the page with the typed line was not redrawn");
  assert.equal(workspace.localSaveState.value, "error");
  assert.match(workspace.error.value, /不能为空/u);
});

test("a fit with nothing typed shows the host's answer as before", async () => {
  const workspace = useResumeWorkspace();
  await workspace.openDraft("a");
  const fitting = workspace.lineSpacing.fit();
  await pause(20);
  finishFit();
  await fitting;
  assert.equal(workspace.activeDraft.value.structure.fitted, true);
  assert.equal(workspace.activeDraft.value.revision, 2);
  assert.equal(workspace.localSaveState.value, "saved");
});
