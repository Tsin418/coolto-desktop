/** The table being looked at before it is imported: cells, what each column holds, and the ticks. */
import { computed, ref, shallowRef } from "vue";

import type { ApplicationRecord } from "@desktop/types";
import { readTable, type SheetColumn } from "../../../../tracker/sheet/columns";
import { MAX_SHEET_ROWS, parseDelimited } from "../../../../tracker/sheet/delimited";
import { planRows } from "../../../../tracker/sheet/plan";
import { MAX_SHEET_FILE_BYTES, readSheetFile } from "../../../../tracker/sheet/read-file";
import { translate, translateFormat } from "../i18n/locale";

export const PAGE_SIZE = 50;
export const MAX_PASTED = 2_000_000;

export function useSheetPreview(existing: () => readonly ApplicationRecord[]) {
  const cells = shallowRef<string[][]>([]);
  const headings = shallowRef<string[]>([]);
  const columns = shallowRef<SheetColumn[]>([]);
  const removed = ref(new Set<number>());
  const ticks = ref(new Map<number, boolean>());
  const page = ref(0);
  const onlyProblems = ref(false);
  const error = ref<string>();
  /** Rows beyond what one import takes. */
  const left = ref(0);
  const loaded = computed(() => cells.value.length > 0);

  function load(table: string[][]): void {
    const read = readTable(table);
    if (!read.rows.length) {
      error.value = translate("没有读到记录。在表格里选中要导入的行（最好带表头），复制后粘贴到这里。");
      return;
    }
    error.value = undefined;
    left.value = Math.max(0, read.rows.length - MAX_SHEET_ROWS);
    cells.value = read.rows.slice(0, MAX_SHEET_ROWS);
    headings.value = read.headings;
    columns.value = read.columns;
    removed.value = new Set();
    ticks.value = new Map();
    page.value = 0;
    onlyProblems.value = false;
  }

  function paste(text: string): void {
    if (text.length > MAX_PASTED) {
      error.value = translate("内容太多了，分几次粘贴。");
      return;
    }
    load(parseDelimited(text));
  }

  async function open(file: File): Promise<void> {
    try {
      // Not read at all when it is too large; the reader says why.
      const bytes = file.size > MAX_SHEET_FILE_BYTES
        ? new Uint8Array(file.size) : new Uint8Array(await file.arrayBuffer());
      load(await readSheetFile(file.name, bytes));
    } catch (cause) {
      error.value = translate(cause instanceof Error ? cause.message : "这个文件读不了。在表格里全选复制，粘贴到这里。");
    }
  }

  const planned = computed(() => planRows(cells.value, columns.value, existing()));
  const rows = computed(() => planned.value.map((row, index) => ({
    ...row, index,
    ticked: row.savable && (ticks.value.get(index) ?? row.chosen),
  })).filter((row) => !removed.value.has(row.index)));
  /** A change to a row must not make it jump out of the filtered list while it is being edited. */
  const flagged = shallowRef<ReadonlySet<number>>(new Set());
  const listed = computed(() => onlyProblems.value ? rows.value.filter((row) => flagged.value.has(row.index)) : rows.value);
  const pages = computed(() => Math.max(1, Math.ceil(listed.value.length / PAGE_SIZE)));
  const at = computed(() => Math.min(page.value, pages.value - 1));
  const shown = computed(() => listed.value.slice(at.value * PAGE_SIZE, (at.value + 1) * PAGE_SIZE));
  const chosen = computed(() => rows.value.filter((row) => row.ticked));
  const summary = computed(() => {
    const parts = [translateFormat("共 {count} 行，选中 {chosen} 行", { count: rows.value.length, chosen: chosen.value.length })];
    const repeated = rows.value.filter((row) => row.problems.some((item) => item.startsWith("duplicate_"))).length;
    const incomplete = rows.value.filter((row) => !row.savable).length;
    if (repeated) parts.push(translateFormat("{count} 行重复", { count: repeated }));
    if (incomplete) parts.push(translateFormat("{count} 行缺公司或岗位", { count: incomplete }));
    if (left.value) parts.push(translateFormat("超出 {count} 行的部分没有读", { count: MAX_SHEET_ROWS }));
    return parts;
  });
  const allTicked = computed(() => rows.value.some((row) => row.savable) &&
    rows.value.filter((row) => row.savable).every((row) => row.ticked));

  return {
    allTicked, at, cells, chosen, columns, error, headings, listed, loaded, onlyProblems, pages, rows, shown, summary,
    open, paste,
    edit(row: number, column: number, value: string): void {
      const next = [...cells.value];
      next[row] = [...next[row]!];
      next[row]![column] = value;
      cells.value = next;
    },
    /** One column holds one thing, except notes: the column that had it gives it up. */
    assign(column: number, field: SheetColumn): void {
      columns.value = columns.value.map((current, index) => index === column ? field
        : field && field !== "note" && current === field ? "" : current);
      ticks.value = new Map();
    },
    tick(row: number, on: boolean): void { ticks.value = new Map(ticks.value).set(row, on); },
    /** Everything that can be saved, or nothing; repeated rows are included only on purpose. */
    tickAll(on: boolean): void { ticks.value = new Map(rows.value.map((row) => [row.index, on])); },
    remove(row: number): void { removed.value = new Set(removed.value).add(row); },
    filter(on: boolean): void {
      flagged.value = new Set(rows.value.filter((row) => row.problems.length).map((row) => row.index));
      onlyProblems.value = on;
      page.value = 0;
    },
    turn(step: number): void { page.value = at.value + step; },
    back(): void { cells.value = []; error.value = undefined; },
  };
}

export type SheetPreview = ReturnType<typeof useSheetPreview>;
