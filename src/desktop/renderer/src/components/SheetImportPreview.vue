<script setup lang="ts">
/** The rows before they are saved; a column or a cell that was read wrong is changed here. */
import { Trash2 } from "@lucide/vue";
import { computed } from "vue";

import { salaryText } from "../../../../reply/reply-terms";
import { APPLICATION_STATUSES, type ApplicationStatus } from "../../../../tracker/types";

import { SHEET_FIELDS, SHEET_HEADINGS, type SheetColumn, type SheetField } from "../../../../tracker/sheet/columns";
import { dayText, minuteText } from "../../../../tracker/sheet/dates";
import type { PlannedRow, SheetProblem } from "../../../../tracker/sheet/plan";
import { appLocale, translate, translateFormat } from "../i18n/locale";
import { deliveryLabel, STATUS_LABELS } from "../tracker/application-labels";
import type { SheetPreview } from "../tracker/use-sheet-preview";

const props = defineProps<{ preview: SheetPreview }>();
const { allTicked, at, cells, columns, guessed, headings, listed, onlyProblems, order, pages, shown, summary } = props.preview;

/** The columns on screen; a table without a status column gets one, so that each row can still be set. */
const slots = computed((): Array<number | null> => {
  if (columns.value.includes("status")) return [...order.value];
  const after = order.value.reduce((found, column, place) =>
    ["company", "role", "appliedAt"].includes(columns.value[column]!) ? place + 1 : found, 0);
  return [...order.value.slice(0, after), null, ...order.value.slice(after)];
});

const PROBLEMS: Record<SheetProblem, string> = {
  missing_company: "缺公司", missing_role: "缺岗位", duplicate_saved: "已经记过", duplicate_in_table: "表里重复",
  not_applied: "还没投", unknown_status: "状态认不出，原文记在备注", guessed_year: "年份是推断的",
  bad_date: "日期认不出，原文记在备注", bad_interview: "面试时间认不出，记在备注", interview_without_time: "面试缺钟点，记在备注",
  maybe_duplicate: "可能和另一条重复", withdrawn: "你撤掉的，记为已拒绝", not_a_record: "不是投递记录",
};

const checked = (event: Event) => (event.target as HTMLInputElement).checked;
const valueOf = (event: Event) => (event.target as HTMLInputElement | HTMLSelectElement).value;
const name = (field: SheetField) => translate(SHEET_HEADINGS[field][0]);

/** How a cell was understood, where that is not plain from the cell itself. */
function reading(row: PlannedRow, field: SheetColumn, value: string): string {
  if (!value) return "";
  const { record } = row;
  const text = field === "channel" ? deliveryLabel(record.deliveryMethod)
    : field === "appliedAt" && record.appliedAt ? dayText(new Date(record.appliedAt))
    : field === "interviewAt" && record.interview ? minuteText(new Date(record.interview.at))
    : "";
  return text === value ? "" : text;
}

/** The Offer the row would fill in, said before it is saved. */
function offerLine({ record: { offer } }: PlannedRow): string {
  if (!offer) return "";
  const parts = [
    salaryText(offer, appLocale.value === "zh-CN" ? "zh" : "en"),
    offer.totalPackage === null ? "" : translateFormat("总包 {amount}", { amount: offer.totalPackage.toLocaleString("en-US") }),
    offer.replyBy ? translateFormat("{day} 前答复", { day: offer.replyBy }) : "",
    offer.decision === "accepted" ? translate("已接受") : offer.decision === "declined" ? translate("已婉拒") : "",
  ].filter(Boolean);
  return parts.length ? translateFormat("记到 Offer：{terms}", { terms: parts.join(" · ") }) : "";
}
const placeholder = (field: SheetColumn) => field === "company" ? translate("补公司名") : field === "role" ? translate("补岗位") : "";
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
          <th v-for="(column, place) in slots" :key="column ?? 'status'"
            :class="[column === null ? 'sheet-col-status' : `sheet-col-${columns[column] || 'none'}`, { unused: column !== null && !columns[column] }]">
            <span v-if="column === null" class="sheet-virtual">{{ name('status') }}</span>
            <template v-else>
              <select :value="columns[column]" :aria-label="$tf('第 {number} 列是什么', { number: place + 1 })"
                @change="preview.assign(column, valueOf($event) as SheetColumn)">
                <option value="">{{ $t('不导入') }}</option>
                <option v-for="option in SHEET_FIELDS" :key="option" :value="option">{{ name(option) }}</option>
              </select>
              <small v-if="headings[column]" :title="headings[column]">{{ headings[column] }}</small>
              <small v-if="guessed.has(column) && columns[column]" class="sheet-guessed">{{ $t('猜的，请核对') }}</small>
              <small v-if="columns[column] === 'salary'">{{ $t('记在备注里') }}</small>
            </template>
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
            <span v-if="row.gained && row.ticked" data-testid="sheet-gained">{{ $t('同一岗位另一行的内容会一起导入') }}</span>
          </td>
          <td v-for="(column, place) in slots" :key="column ?? 'status'" :class="{ unused: column !== null && !columns[column] }">
            <template v-if="column === null || columns[column] === 'status'">
              <select :value="row.ticked ? row.record.status : 'skip'" :disabled="!row.savable" data-testid="sheet-status"
                :aria-label="$tf('第 {number} 行的状态', { number: row.index + 1 })"
                @change="preview.setStatus(row.index, valueOf($event) as ApplicationStatus | 'skip')">
                <option v-for="status in APPLICATION_STATUSES" :key="status" :value="status">{{ STATUS_LABELS[status] }}</option>
                <option value="skip">{{ $t('不导入') }}</option>
              </select>
              <small v-if="column !== null && cells[row.index]![column]" :title="cells[row.index]![column]">{{ cells[row.index]![column] }}</small>
              <small v-if="offerLine(row)" class="sheet-offer">{{ offerLine(row) }}</small>
            </template>
            <template v-else>
              <input :value="cells[row.index]![column]" :title="cells[row.index]![column]"
                :placeholder="placeholder(columns[column]!)"
                :class="{ missing: !row.savable && placeholder(columns[column]!) && !cells[row.index]![column]?.trim() && !row.problems.includes('not_a_record') }"
                :aria-label="$tf('第 {row} 行第 {column} 列', { row: row.index + 1, column: place + 1 })"
                @change="preview.edit(row.index, column, valueOf($event))" />
              <small v-if="reading(row, columns[column]!, cells[row.index]![column] ?? '')">→ {{ reading(row, columns[column]!, cells[row.index]![column] ?? '') }}</small>
            </template>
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
