<script setup lang="ts">
import { Info, TriangleAlert } from "@lucide/vue";
import { computed, ref } from "vue";

import type { NoticeCheckView } from "@desktop/types";
import { approvalFieldValue } from "../app/approval-field-value";
import DialogSelect from "../components/DialogSelect.vue";
import OfferFields from "../components/OfferFields.vue";
import { translateSentences } from "../i18n/host-sentences";
import { translate } from "../i18n/locale";
import type { OfferForm } from "../tracker/offer-form";
import { noticeTime } from "./notice-time";
import NoticeManualTime from "./NoticeManualTime.vue";
import NoticeRoundPick from "./NoticeRoundPick.vue";
import { NEW_APPLICATION } from "./use-notice-check";

const props = defineProps<{
  view: NoticeCheckView; choice: string; companyName: string; roleName: string; round: string; disabled: boolean;
  manualAs: string; manualAt: string;
}>();
const offer = defineModel<OfferForm | undefined>("offer");
defineEmits<{
  choose: [value: string]; rename: [field: "companyName" | "roleName", value: string]; pick: [value: string];
  time: [field: "as" | "at", value: string];
}>();

/** A saved time that the notice replaces, as "old → new". */
function moved(field: { label: string; value: string }): [string, string] | null {
  const [from, to] = field.value.split(" → ");
  return field.label === "时间" && from && to && !Number.isNaN(Date.parse(from)) ? [from, to] : null;
}

const DOUBTS = {
  kind: "没有认出这是哪种通知。可以交给助手来读，或者在「投递与面试」里自己记一下。",
  time: "时间没有写清楚，或者不止一个。可以在上面的原文里只留下面试时间，也可以交给助手来读。",
  length: "内容太长，请交给助手来读，或只留下通知本身。",
  round: "通知里不止一轮面试。可以在上面的原文里只留下其中一场，存好后再贴另一场，也可以交给助手来读。",
  old: "只认出了原来的时间，没有新时间。收到新时间后再贴一次，或在上面的原文里补上新时间。",
  sides: "分不清哪个是原来的时间、哪个是新时间，所以没有改。可以在上面的原文里删掉旧时间、只留新时间，或点“交给助手识别”。",
  open: "看不出这场面试最后定在什么时间，所以没有改。等对方确定后再贴一次，或在上面的原文里只留下确定的时间，也可以点“交给助手识别”。",
  ampm: "新时间没有写上午还是下午。请在上面的原文里补上（例如“下午4点”），或点“交给助手识别”。",
} as const;
/** The short form, above fields the user can fill in right here. */
const REASONS = {
  kind: "没有认出这是哪种通知。", time: "时间没有写清楚，或者不止一个。", length: "内容太长。",
  round: "通知里不止一轮面试。", old: "只认出了原来的时间，没有新时间。", sides: "分不清哪个是原来的时间、哪个是新时间。",
  open: "看不出最后定在什么时间。", ampm: "新时间没有写上午还是下午。",
} as const;
/** More than this is easier to find by typing. */
const FILTER_FROM = 9;

const found = computed(() => props.view.recognized ? props.view : props.view.manual);
const manual = computed(() => props.view.manual);
const filter = ref("");
const applications = computed(() => {
  const words = filter.value.trim().toLowerCase().split(/\s+/u).filter(Boolean);
  return (found.value?.applications ?? []).filter((item) => item.id === props.choice ||
    words.every((word) => `${item.companyName} ${item.roleName}`.toLowerCase().includes(word)));
});
const options = computed(() => [
  ...applications.value.map((item) => ({ value: item.id, label: `${item.companyName} · ${item.roleName}` })),
  { value: NEW_APPLICATION, label: translate("还没有记录，添加一条投递") },
]);
</script>

<template>
  <p v-if="!view.recognized && !view.manual" class="loop-rule notice-doubt" role="status">
    <Info :size="15" aria-hidden="true" /><span>{{ $t(DOUBTS[view.doubt]) }}</span>
  </p>
  <section v-else class="notice-result">
    <p v-if="manual" role="status">{{ $t(REASONS[manual.doubt]) }} {{ $t('对照原文在下面填上时间，就能保存。') }}</p>
    <p v-else role="status">{{ $t('认出了下面的内容，请对照原文核对。') }}</p>
    <ul v-if="view.recognized && view.update?.warnings.length" class="approval-notes">
      <li v-for="warning in view.update.warnings" :key="warning">
        <TriangleAlert :size="14" aria-hidden="true" /><span>{{ $t(warning) }}</span></li>
    </ul>
    <label v-if="(found?.applications.length ?? 0) >= FILTER_FROM"><span>{{ $t('筛选投递') }}</span>
      <input v-model="filter" type="search" :disabled="disabled" data-testid="notice-filter"
        :placeholder="$t('输入公司或岗位名')"></label>
    <label><span>{{ $t('哪一条投递') }}</span>
      <DialogSelect :model-value="choice" :options="options" :disabled="disabled" :aria-label="$t('哪一条投递')"
        :placeholder="$t('选一条投递')" @update:model-value="$emit('choose', $event)" /></label>
    <div v-if="choice === NEW_APPLICATION" class="loop-two-column">
      <label><span>{{ $t('公司') }}</span>
        <input :value="companyName" maxlength="200" :disabled="disabled" data-testid="notice-company"
          @input="$emit('rename', 'companyName', ($event.target as HTMLInputElement).value)"></label>
      <label><span>{{ $t('岗位') }}</span>
        <input :value="roleName" maxlength="200" :disabled="disabled" data-testid="notice-role"
          @input="$emit('rename', 'roleName', ($event.target as HTMLInputElement).value)"></label>
    </div>
    <p v-if="choice === NEW_APPLICATION && !(companyName.trim() && roleName.trim())">{{ $t('填上公司和岗位名就能保存') }}</p>
    <NoticeManualTime v-if="manual" :manual="manual" :as="manualAs" :at="manualAt" :disabled="disabled"
      @time="(field, value) => $emit('time', field, value)" />
    <template v-if="view.recognized">
    <NoticeRoundPick v-if="view.pick" :pick="view.pick" :value="round" :disabled="disabled" @pick="$emit('pick', $event)" />
    <dl v-if="view.update" class="approval-summary">
      <template v-for="field in view.update.facts" :key="field.label">
        <dt>{{ $t(field.label === '时间' ? '面试时间' : field.label) }}</dt>
        <dd v-if="moved(field)">{{ $t('原来') }} <s>{{ noticeTime(moved(field)![0]) }}</s> → {{ $t('改为') }}
          <strong>{{ noticeTime(moved(field)![1]) }}</strong></dd>
        <dd v-else>{{ approvalFieldValue(field) }}</dd>
      </template>
    </dl>
    <fieldset v-if="view.offer && offer" class="notice-offer" :disabled="disabled">
      <legend>{{ $t('Offer 内容') }}</legend>
      <p>{{ $t('认不出的留空，请对照原文补上或改正。') }}</p>
      <p v-if="view.offer.periodUnknown && !offer.salaryPeriod" class="notice-period" role="status">
        {{ $t('原文没有写薪资是按月还是按年，选一下才能保存。') }}</p>
      <OfferFields v-model="offer" />
    </fieldset>
    <p v-if="view.problem">{{ translateSentences(view.problem) }}</p>
    </template>
  </section>
</template>

<style scoped>
.notice-doubt { display: flex; align-items: flex-start; gap: 8px; font-size: .8125rem; }
.notice-doubt svg { flex: none; margin-top: 2px; }
.notice-result { display: grid; gap: 14px; padding: 14px; border: 1px solid var(--border); border-radius: 12px; }
.notice-result label { display: grid; gap: 6px; color: var(--text-soft); font-size: .8125rem; }
.notice-result .approval-summary, .notice-result .approval-notes { margin: 0; }
.notice-result > p { margin: 0; color: var(--text-soft); font-size: .8125rem; }
.notice-offer { min-width: 0; margin: 0; padding: 0; border: 0; }
.notice-offer legend { padding: 0; font-weight: 600; font-size: .875rem; }
.notice-offer > p { margin: 4px 0 10px; color: var(--text-soft); font-size: .8125rem; }
.notice-offer .notice-period { color: var(--warning); }
</style>
