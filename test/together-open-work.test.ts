/** Reminders, mail, the fill window, quitting, restoring and clearing meet a dialog or an import that is not done. */
import assert from "node:assert/strict";
import test from "node:test";

import { deferred, mountComposable } from "./support/renderer-mount.js";
import { loadComponent, mountSfc, registerSfc, settle, type FakeNode } from "./support/tracker-sfc.js";

class Field {
  public open = true;
  public readonly dialog: any;
  public constructor(heading: string, readonly kind = "", readonly modal = true) {
    const field = this;
    this.dialog = {
      get isConnected() { return field.open; }, getAttribute: () => null,
      matches: (selector: string) => selector.includes("aria-modal") ? modal : Boolean(kind) && selector.includes(kind),
      closest: (selector: string) => kind && selector.includes(kind) ? {} : null,
      querySelector: () => ({ textContent: heading }),
    };
  }
  public matches(): boolean { return true; }
  public closest(): unknown { return this.dialog; }
}
const page = globalThis as any;
page.Element = Field;
const typing = new Set<(event: unknown) => void>();
page.document = {
  querySelectorAll: () => [], activeElement: null,
  addEventListener: (name: string, listener: (event: unknown) => void) => { if (name === "input") typing.add(listener); },
  removeEventListener: () => undefined,
};
const type = (field: Field) => { for (const listener of typing) listener({ target: field }); };
const unloading = new Set<(event: any) => void>();
const holdsQuit = () => {
  let held = false;
  for (const listener of unloading) listener({ preventDefault: () => { held = true; } });
  return held;
};
let quitBlocked: () => void = () => undefined;
let quits = 0;
const steps: Array<ReturnType<typeof deferred<void>>> = [];
const created: string[] = [];
page.window = {
  setTimeout, addEventListener: (name: string, listener: (event: any) => void) => { if (name === "beforeunload") unloading.add(listener); },
  removeEventListener: (_name: string, listener: (event: any) => void) => unloading.delete(listener),
  coolto: {
    window: { onQuitBlocked: (listener: () => void) => { quitBlocked = listener; return () => undefined; }, quit: async () => { quits += 1; } },
    applications: {
      prepareCreate: async ({ companyName }: any) => { const step = deferred<void>(); steps.push(step); await step.promise; return { id: companyName, duplicate: null }; },
      executeProposal: async (id: string) => { created.push(id); return { id }; }, get: async () => ({ updatedAt: "t", status: "applied" }),
      importBatches: { list: async () => [], record: async () => undefined, forget: async () => undefined },
    },
    tracker: { detail: async () => ({ statusEvents: [], interviews: [], notes: [], reminders: [] }) },
  },
};

registerSfc(["OpenFormsDialog", "ClearLocalData"]);
const dialog = await loadComponent("OpenFormsDialog");
const clear = await loadComponent("ClearLocalData");
const renderer = "../src/desktop/renderer/src/";
const { mayLeaveDialogs } = await import(`${renderer}app/leave-dialogs.js`) as any;
const { startSheetImport, sheetBatch } = await import(`${renderer}tracker/use-sheet-batch.js`) as any;
const { useDataRestore } = await import(`${renderer}privacy/use-data-restore.js`) as any;

const { root } = mountSfc(dialog);
const press = async (from: FakeNode, label: string) => {
  const button = from.byTag("button").find((node) => node.text.includes(label));
  assert.ok(button, `no ${label} in: ${from.text}`);
  await button.props.onClick({ detail: 1 });
  await settle();
};
const answerOf = async () => {
  const answer: { value?: boolean } = {};
  void mayLeaveDialogs().then((value: boolean) => { answer.value = value; });
  await settle();
  return answer;
};

test("a page that opens by itself asks about the words in an open dialog first", async () => {
  assert.equal((await answerOf()).value, true);
  const interview = new Field("安排面试");
  type(interview);
  const stays = await answerOf();
  assert.match(root.text, /安排面试.*打开别的页面/u);
  assert.equal(stays.value, undefined);
  await press(root, "返回保存");
  assert.equal(stays.value, false);

  const goes = await answerOf();
  await press(root, "不保存，直接打开");
  assert.deepEqual([goes.value, holdsQuit(), root.text], [true, false, ""]);
  assert.equal((await answerOf()).value, true, "asked once, not for every page");

  type(interview);
  interview.open = false; // Saved.
  assert.equal((await answerOf()).value, true);
});

test("a reply lies over every page and is not lost, so only quitting asks about it", async () => {
  const reply = new Field("写回复", ".reply-dialog");
  type(reply);
  assert.equal((await answerOf()).value, true);
  assert.equal(holdsQuit(), true);
  reply.open = false;
  // The form of a job's requirements is part of the apply panel, which closes when a page opens.
  const rules = new Field("岗位的投递要求", ".apply-sheet", false);
  type(rules);
  const asked = await answerOf();
  assert.match(root.text, /岗位的投递要求/u);
  await press(root, "返回保存");
  assert.equal(asked.value, false);
  rules.open = false;
});

const RECORD = { roleName: "后端", appliedAt: null, deliveryMethod: "manual", targetUrl: null, contact: null, referralCode: null, status: "applied", interview: null, note: "" };
const restoreOf = () => {
  const applied: string[] = [];
  const { result } = mountComposable<any>(() => useDataRestore({
    choose: async () => ({ restoreId: "r", fileName: "a", sizeBytes: 1, noPassphrase: true }),
    open: async () => ({ restoreId: "r", exportedAt: "2026-12-01T00:00:00.000Z", setAside: false, counts: [{ kind: "experience", added: 1, existing: 0, invalid: 0, noRoom: 0 }] }),
    apply: async (id: string) => { applied.push(id); return { counts: [] }; }, cancel: async () => undefined,
  }));
  return { applied, restore: result };
};

test("while a table is saved nothing takes the data away under it, and quitting stops it between two rows", async () => {
  const importing = startSheetImport([{ ...RECORD, companyName: "甲" }, { ...RECORD, companyName: "乙" }, { ...RECORD, companyName: "丙" }]);
  await settle();
  steps[0]!.resolve();
  await settle();
  assert.deepEqual(created, ["甲"]);

  const { applied, restore } = restoreOf();
  await restore.choose();
  await restore.apply();
  assert.match(restore.error.value, /表格导入（1 \/ 3）还没有做完/u);
  assert.deepEqual(applied, []);

  let cleared = 0;
  const settings = mountSfc(clear, { clear: async () => { cleared += 1; return { status: "cleared" }; } });
  await press(settings.root, "清除本机数据");
  assert.match(settings.root.text, /表格导入（1 \/ 3）还没有做完/u);
  assert.equal(cleared, 0);

  assert.equal(holdsQuit(), true);
  quitBlocked();
  await settle();
  assert.match(root.text, /表格导入（1 \/ 3）还没有做完。现在退出会停在这里/u);
  await press(root, "继续等");
  assert.equal(quits, 0);
  quitBlocked();
  await settle();
  const quitting = press(root, "停下并退出");
  await settle();
  assert.equal(quits, 0, "the row at hand is finished first");
  steps[1]!.resolve();
  await quitting;
  await importing;
  assert.deepEqual([created, quits, holdsQuit()], [["甲", "乙"], 1, false]);
  assert.equal(sheetBatch.value.phase, "saved");

  await restore.apply();
  assert.deepEqual([applied, restore.error.value], [["r"], undefined]);
});

test("a restore, which loads the page anew, waits for the words in a dialog behind the settings", async () => {
  const note = new Field("新增笔记");
  type(note);
  const { applied, restore } = restoreOf();
  await restore.choose();
  await restore.apply();
  assert.match(restore.error.value, /新增笔记.*先保存或关掉/u);
  note.open = false;
  await restore.apply();
  assert.deepEqual(applied, ["r"]);
});
