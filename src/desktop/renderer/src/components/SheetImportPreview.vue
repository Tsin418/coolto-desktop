<script setup lang="ts">
/** The rows before they are saved; a column or a cell that was read wrong is changed here. */
import { Trash2 } from "@lucide/vue";

import { SHEET_FIELDS, SHEET_HEADINGS, type SheetColumn, type SheetField } from "../../../../tracker/sheet/columns";
import { dayText, minuteText } from "../../../../tracker/sheet/dates";
import type { PlannedRow, SheetProblem } from "../../../../tracker/sheet/plan";
import { translate } from "../i18n/locale";
import { deliveryLabel, STATUS_LABELS } from "../tracker/application-labels";
import type { SheetPreview } from "../tracker/use-sheet-preview";

const props = defineProps<{ preview: SheetPreview }>();
const { allTicked, at, cells, columns, headings, listed, onlyProblems, pages, shown, summary } = props.preview;

const PROBLEMS: Record<SheetProblem, string> = {
  missing_company: "缺公司", missing_role: "缺岗位", duplicate_saved: "已经记过", duplicate_in_table: "表里重复",
  not_applied: "还没投", unknown_status: "状态认不出，原文记在备注", guessed_year: "年份是推断的",
  bad_date: "日期认不出，原文记在备注", bad_interview: "面试时间认不出，记在备注", interview_without_time: "面试缺钟点，记在备注",
};

const checked = (event: Event) => (event.target as HTMLInputElement).checked;
const valueOf = (event: Event) => (event.target as HTMLInputElement | HTMLSelectElement).value;
const name = (field: SheetField) => translate(SHEET_HEADINGS[field][0]);

/** How a cell was understood, where that is not plain from the cell itself. */
function reading(row: PlannedRow, field: SheetColumn, value: string): string {
  if (!value) return "";
  const { record } = row;
  const text = field === "status" ? STATUS_LABELS[record.status]
    : field === "channel" ? deliveryLabel(record.deliveryMethod)
    : field === "appliedAt" && record.appliedAt ? dayText(new Date(record.appliedAt))
    : field === "interviewAt" && record.interview ? minuteText(new Date(record.interview.at))
    : "";
  return text === value ? "" : text;
}
</script>

<template>
  <div class="sheet-summary">
    <p role="status">{{ summary.join(' · ') }}</p>
    <label><input type="checkbox" :checked="onlyProblems" @change="preview.filter(checked($event))" />{{ $t('只看要留意的行') }}</label>
  </div>
  <div class="sheet-table app-scrollbar">
    <table>
      <thead>
        <tr>
          <th class="sheet-tick"><input type="checkbox" :checked="allTicked" :aria-label="$t('全选')" @change="preview.tickAll(checked($event))" /></th>
          <th class="sheet-note">{{ $t('要留意') }}</th>
          <th v-for="(field, column) in columns" :key="column" :class="{ unused: !field }">
            <select :value="field" :aria-label="$tf('第 {number} 列是什么', { number: column + 1 })"
              @change="preview.assign(column, valueOf($event) as SheetColumn)">
              <option value="">{{ $t('不导入') }}</option>
              <option v-for="option in SHEET_FIELDS" :key="option" :value="option">{{ name(option) }}</option>
            </select>
            <small v-if="headings[column]" :title="headings[column]">{{ headings[column] }}</small>
          </th>
          <th class="sheet-tick"><span class="sr-only">{{ $t('去掉') }}</span></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in shown" :key="row.index" :class="{ unticked: !row.ticked }" data-testid="sheet-row">
          <td class="sheet-tick">
            <input type="checkbox" :checked="row.ticked" :disabled="!row.savable"
              :aria-label="$tf('导入第 {number} 行', { number: row.index + 1 })" @change="preview.tick(row.index, checked($event))" />
          </td>
          <td class="sheet-note">
            <span v-for="problem in row.problems" :key="problem" :class="{ blocking: problem.startsWith('missing_') }">{{ $t(PROBLEMS[problem]) }}</span>
          </td>
          <td v-for="(field, column) in columns" :key="column" :class="{ unused: !field }">
            <input :value="cells[row.index]![column]" :title="cells[row.index]![column]"
              :aria-label="$tf('第 {row} 行第 {column} 列', { row: row.index + 1, column: column + 1 })"
              @change="preview.edit(row.index, column, valueOf($event))" />
            <small v-if="reading(row, field, cells[row.index]![column] ?? '')">→ {{ reading(row, field, cells[row.index]![column] ?? '') }}</small>
          </td>
          <td class="sheet-tick">
            <button class="icon-button" type="button" :aria-label="$tf('去掉第 {number} 行', { number: row.index + 1 })"
              :title="$t('去掉')" @click="preview.remove(row.index)"><Trash2 :size="14" aria-hidden="true" /></button>
          </td>
        </tr>
      </tbody>
    </table>
    <p v-if="!listed.length" class="sheet-empty">{{ $t('没有要留意的行。') }}</p>
  </div>
  <div v-if="pages > 1" class="sheet-pages">
    <button class="secondary-button" type="button" :disabled="at === 0" @click="preview.turn(-1)">{{ $t('上一页') }}</button>
    <span>{{ $tf('第 {page} / {pages} 页', { page: at + 1, pages }) }}</span>
    <button class="secondary-button" type="button" :disabled="at >= pages - 1" @click="preview.turn(1)">{{ $t('下一页') }}</button>
  </div>
</template>
