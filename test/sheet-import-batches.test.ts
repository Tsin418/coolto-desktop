import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";

import { addImported, IMPORT_BATCH_DAYS, MAX_IMPORT_BATCHES, MAX_IMPORT_ITEMS, withinLimits } from "../src/tracker/sheet/import-batches.js";
import { undoImport, type SheetImportPorts } from "../src/tracker/sheet/import-run.js";
import { APPLICATION_GONE } from "../src/tracker/types.js";
import { openStore } from "./support/tracker-real-store.js";

const { electronSheetImportBatches, sheetImportsWritten } = await import(
  "../src/desktop/main/application-library/electron-sheet-import-batches.js"
);
const { parseImportForget, parseImportRecord } = await import("../src/desktop/main/application-library/application-sheet-ipc.js");
const { accountLocalPaths } = await import("../src/desktop/main/privacy/local-account-cleanup.js");
const { app } = await import("electron");

const API = "https://api.example";
const NOW = Date.parse("2026-12-25T08:00:00Z");
const item = (id: string, stamp = "s") => ({ id, label: `星河 · ${id}`, stamp });
const BATCH = "00000000-0000-4000-8000-000000000001";

/** Applications as the undo sees them: what each looks like now. */
function library(records: Map<string, string>): SheetImportPorts {
  return {
    applications: {
      get: async (id) => {
        if (!records.has(id)) throw new Error(APPLICATION_GONE);
        return { id, updatedAt: records.get(id)!, status: "applied" } as never;
      },
      list: async () => ({ items: [] }), prepareCreate: async () => ({ id: "unused" }),
      prepareDelete: async (id) => ({ id }),
      executeProposal: async (id) => { records.delete(id); },
    },
    detail: async () => ({ interviews: [], notes: [], reminders: [] }) as never,
  };
}

test("an import is still known after a restart, and what was changed since is left alone", async () => {
  await openStore();
  const before = electronSheetImportBatches(API, "restart", () => true);
  // As the window does it: one after the other without waiting.
  await Promise.all([item("a", "t1|applied"), item("b", "t1|applied"), item("c", "t1|applied")].map((it) => before.record(BATCH, it)));
  await sheetImportsWritten();

  const after = electronSheetImportBatches(API, "restart", () => true);
  const [batch] = await after.list();
  assert.deepEqual(batch!.items.map(({ id }) => id), ["a", "b", "c"]);
  const records = new Map([["a", "t1"], ["b", "t2"]]);
  const forgotten: Promise<void>[] = [];
  const outcome = await undoImport(batch!.items, library(records), { onSettled: ({ id }) => { forgotten.push(after.forget(batch!.id, [id])); } });
  await Promise.all(forgotten);
  assert.deepEqual([outcome.removed, outcome.gone, outcome.kept.map(({ id }) => id)], [1, 1, ["b"]]);
  assert.deepEqual([...records.keys()], ["b"]);
  assert.deepEqual(await electronSheetImportBatches(API, "restart", () => true).list(), []);
});

test("a record that could not be deleted stays in the list to be tried again", async () => {
  const ports = library(new Map([["a", "t1"]]));
  ports.applications.executeProposal = async () => { throw new Error("disk"); };
  const settled: string[] = [];
  await undoImport([item("a", "t1|applied")], ports, { onSettled: ({ id }) => settled.push(id) });
  assert.deepEqual(settled, []);
});

test("the list holds the latest imports only, and no batch in half", () => {
  let batches = withinLimits([], NOW);
  for (let at = 0; at < MAX_IMPORT_BATCHES + 2; at += 1) batches = addImported(batches, `b${at}`, item("x"), NOW + at * 1_000);
  assert.equal(batches.length, MAX_IMPORT_BATCHES);
  assert.equal(batches[0]!.id, `b${MAX_IMPORT_BATCHES + 1}`);
  assert.deepEqual(withinLimits(batches, NOW + (IMPORT_BATCH_DAYS + 1) * 86_400_000), []);
  const long = (id: string, count: number, second: number) =>
    ({ id, createdAt: new Date(NOW + second * 1_000).toISOString(), items: Array.from({ length: count }, (_, at) => item(String(at))) });
  assert.deepEqual(withinLimits([long("old", 2, 0), long("new", MAX_IMPORT_ITEMS - 1, 1)], NOW).map(({ id }) => id), ["new"]);
  const [full] = addImported([long("full", MAX_IMPORT_ITEMS, 0)], "full", item("over"), NOW);
  assert.equal(full!.items.length, MAX_IMPORT_ITEMS);
});

test("the file says nothing without the key, goes with the local data, and is not written back after a clear", async () => {
  let open = true;
  const store = electronSheetImportBatches(API, "cleared", () => open);
  await store.record(BATCH, item("a"));
  const root = accountLocalPaths(API, "cleared", app.getPath("userData")).find(({ rootName }) => rootName === "sheet-import")!;
  assert.deepEqual(await readdir(root.path), ["batches.coolto"]);
  assert.equal(root.path.startsWith(join(app.getPath("userData"), "sheet-import")), true);
  const kept = await readFile(join(root.path, "batches.coolto"), "utf8");
  open = false;
  await store.record(BATCH, item("b"));
  assert.equal(await readFile(join(root.path, "batches.coolto"), "utf8"), kept);
});

test("what the window sends is checked", () => {
  assert.deepEqual(parseImportRecord({ batchId: BATCH, item: { ...item("a"), more: 1 } }), { batchId: BATCH, item: item("a") });
  assert.deepEqual(parseImportRecord({ batchId: BATCH, item: { ...item("a"), job: "jd" } }).item, { ...item("a"), job: "jd" });
  assert.throws(() => parseImportRecord({ batchId: "../x", item: item("a") }), /不合法/u);
  assert.throws(() => parseImportRecord({ batchId: BATCH, item: { ...item("a"), job: 1 } }), /不合法/u);
  assert.throws(() => parseImportRecord({ batchId: BATCH, item: { id: "a", label: "x".repeat(701), stamp: "" } }), /不合法/u);
  assert.throws(() => parseImportForget({ batchId: BATCH, ids: [1] }), /不合法/u);
});
