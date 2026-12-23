import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";

// The host takes one change of a draft at a time and refuses a second one. A line typed while a
// save to the library or an export is being worked out must still be stored, and stay on the page.
let host = { text: "old", revision: 1, inLibrary: false };
let busy = false;
let finish!: () => void;
const detail = () => ({
  artifactId: "a", revision: host.revision, structure: { layout_tuning: {} }, text: host.text,
  pendingChange: null, deliveryManifest: null, cloudResumeId: host.inLibrary ? "r" : null,
}) as any;
function slowly<T>(answer: () => T): Promise<T> {
  busy = true;
  return new Promise((resolve) => {
    finish = () => { const value = answer(); busy = false; resolve(value); };
  });
}
(globalThis as any).window = { coolto: { resumeDrafts: {
  list: async () => [],
  get: async () => detail(),
  edit: async (input: { text: string }) => {
    if (busy) throw new Error("当前简历正在执行其他操作，请稍候再试");
    host = { ...host, text: input.text, revision: host.revision + 1 };
    return detail();
  },
  save: () => slowly(() => { host = { ...host, inLibrary: true, revision: host.revision + 1 }; return detail(); }),
  exportPdf: () => slowly(() => ({ status: "exported", filename: "a.pdf" })),
} } };
const { useResumeWorkspace } = await import(
  new URL("../src/desktop/renderer/src/resume-workspace/use-resume-workspace.ts", import.meta.url).href
) as any;
const pause = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));
const typed = { artifactId: "a", target: { type: "bullet", bulletId: "b1" }, text: "typed meanwhile" };

async function opened() {
  const workspace = useResumeWorkspace();
  await workspace.openDraft("a");
  return workspace;
}

beforeEach(() => {
  host = { text: "old", revision: 1, inLibrary: false };
  busy = false;
});

for (const wait of [0, 1000]) {
  test(`a line typed while the resume is saved to the library is kept (autosave after ${wait} ms)`, async () => {
    const workspace = await opened();
    const saving = workspace.saveActiveDraft();
    await pause(20);
    workspace.autosave(typed);
    await pause(wait);
    finish();
    await saving;
    assert.equal(host.text, "typed meanwhile");
    assert.equal(workspace.activeDraft.value.text, "typed meanwhile");
    assert.equal(workspace.activeDraft.value.cloudResumeId, "r");
    assert.equal(workspace.error.value, undefined);
  });
}

test("a line committed with Enter during an export is stored, without a complaint", async () => {
  const workspace = await opened();
  const exporting = workspace.exportActiveDraft();
  await pause(20);
  workspace.autosave(typed);
  const committed = workspace.edit(typed);
  await pause(50);
  finish();
  await Promise.all([exporting, committed]);
  assert.equal(host.text, "typed meanwhile");
  assert.equal(workspace.activeDraft.value.text, "typed meanwhile");
  assert.equal(workspace.error.value, undefined);
  assert.equal(workspace.localSaveState.value, "saved");
});

test("a line whose autosave comes due during an export is stored afterwards", async () => {
  const workspace = await opened();
  const exporting = workspace.exportActiveDraft();
  await pause(20);
  workspace.autosave(typed);
  await pause(1000);
  finish();
  await exporting;
  await pause(50);
  assert.equal(host.text, "typed meanwhile");
  assert.equal(workspace.error.value, undefined);
  assert.equal(workspace.localSaveState.value, "saved");
});
