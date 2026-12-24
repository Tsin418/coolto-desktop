import assert from "node:assert/strict";
import test from "node:test";

import type { DataRestoreDesktopApi, RestoreCount } from "../src/desktop/shared/types.js";
import { deferred, mountComposable } from "./support/renderer-mount.js";

const renderer = "../src/desktop/renderer/src/";
const { useDataRestore } = await import(`${renderer}privacy/use-data-restore.js`) as any;
const { restoreRows } = await import(`${renderer}privacy/data-restore-view.js`) as any;

const ID = "11111111-1111-4111-8111-111111111111";
const count = (added: number, rest: Partial<RestoreCount> = {}): RestoreCount =>
  ({ kind: "experience", added, existing: 0, invalid: 0, noRoom: 0, ...rest });
function setup(overrides: Partial<DataRestoreDesktopApi> = {}, counts = [count(2)]) {
  const calls: unknown[] = [];
  const api: DataRestoreDesktopApi = {
    choose: async () => ({ restoreId: ID, fileName: "a.json", sizeBytes: 1 }),
    open: async (input) => { calls.push(input); return { restoreId: ID, exportedAt: "2026-12-01T00:00:00.000Z", setAside: false, counts }; },
    apply: async (id) => { calls.push(["apply", id]); return { counts }; },
    cancel: async (id) => { calls.push(["cancel", id]); },
    ...overrides,
  };
  const { result, unmount } = mountComposable<any>(() => useDataRestore(api));
  return { dialog: result, unmount, calls };
}

test("choose, open, confirm: nothing is written before the confirmation", async () => {
  const { dialog, calls, unmount } = setup();
  await dialog.choose();
  await dialog.open("a passphrase");
  assert.deepEqual(calls, [{ restoreId: ID, passphrase: "a passphrase" }]);
  await dialog.apply();
  assert.deepEqual(calls.at(-1), ["apply", ID]);
  assert.equal(dialog.result.value.length, 1);
  unmount();
  assert.equal(calls.length, 2, "a finished restore has nothing left to cancel");
});

test("closing the dialog drops the decrypted file; closing the file picker keeps the chosen one", async () => {
  let picked = 0;
  const { dialog, calls, unmount } = setup({
    choose: async () => ++picked === 1 ? { restoreId: ID, fileName: "a.json", sizeBytes: 1 } : undefined,
  });
  await dialog.choose();
  await dialog.open("a passphrase");
  await dialog.choose();
  assert.equal(dialog.file.value.fileName, "a.json");
  assert.ok(dialog.preview.value);
  unmount();
  assert.deepEqual(calls.at(-1), ["cancel", ID]);
});

test("a wrong passphrase is explained and can be corrected", async () => {
  let attempts = 0;
  const { dialog } = setup({
    open: async () => {
      if (++attempts === 1) throw new Error("Error invoking remote method 'data:restore:open': Error: 导出密码不正确，请重新输入。");
      return { restoreId: ID, exportedAt: "2026-12-01T00:00:00.000Z", setAside: false, counts: [count(0, { existing: 2 })] };
    },
  });
  await dialog.choose();
  await dialog.open("");
  assert.equal(dialog.error.value, "请输入导出密码");
  await dialog.open("wrong");
  assert.equal(dialog.error.value, "导出密码不正确，请重新输入。");
  await dialog.open("right");
  assert.equal(dialog.error.value, undefined);
  assert.equal(dialog.nothingNew.value, true, "a second restore of the same file offers nothing to confirm");
});

test("a restore that breaks off says so, can be repeated, and leaves pages to load again", async () => {
  let attempts = 0;
  const { dialog } = setup({
    apply: async () => ++attempts === 1 ? { counts: [], incomplete: "恢复没有全部完成。" } : { counts: [count(2)] },
  });
  await dialog.choose();
  await dialog.open("a passphrase");
  assert.equal(dialog.changed.value, false);
  await dialog.apply();
  assert.deepEqual([dialog.error.value, dialog.result.value, dialog.changed.value], ["恢复没有全部完成。", undefined, true]);
  await dialog.apply();
  assert.deepEqual([dialog.error.value, dialog.result.value.length], [undefined, 1]);
});

test("two clicks restore once", async () => {
  const slow = deferred<{ counts: RestoreCount[] }>();
  let applied = 0;
  const { dialog } = setup({ apply: () => { applied += 1; return slow.promise; } });
  await dialog.choose();
  await dialog.open("a passphrase");
  const first = dialog.apply();
  await dialog.apply();
  slow.resolve({ counts: [] });
  await first;
  assert.equal(applied, 1);
});

test("every outcome of a kind is named, and nothing else", () => {
  assert.deepEqual(restoreRows([count(2, { existing: 1, invalid: 3 }), { ...count(0, { noRoom: 1 }), kind: "delivery_file" }], false), [
    { kind: "experience", label: "经历", text: "新增 2；已有 1，保持不变；3 项无法读取，已跳过" },
    { kind: "delivery_file", label: "原始简历文件", text: "1 份放不下，最多保存 10 份" },
  ]);
  assert.equal(restoreRows([count(2)], true)[0].text, "已恢复 2");
});

test("a backup without a password shows its content at once", async () => {
  const { dialog, calls, unmount } = setup({
    choose: async () => ({ restoreId: ID, fileName: "coolto-materials-backup.json", sizeBytes: 1, noPassphrase: true }),
  });
  await dialog.choose();
  assert.deepEqual(calls, [{ restoreId: ID, passphrase: "" }]);
  assert.ok(dialog.preview.value);
  assert.equal(dialog.error.value, undefined);
  unmount();
});
