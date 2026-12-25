<script setup lang="ts">
import { Info, TriangleAlert } from "@lucide/vue";
import { computed } from "vue";

import type { NoticeCheckView, NoticeSlotOption } from "@desktop/types";
import { approvalFieldValue } from "../app/approval-field-value";
import DialogSelect from "../components/DialogSelect.vue";
import OfferFields from "../components/OfferFields.vue";
import { translateSentences } from "../i18n/host-sentences";
import { translate } from "../i18n/locale";
import type { OfferForm } from "../tracker/offer-form";
import { noticeTime } from "./notice-time";
import NoticeCallOff from "./NoticeCallOff.vue";
import NoticeManualTime from "./NoticeManualTime.vue";
import NoticeRoundPick from "./NoticeRoundPick.vue";
import NoticeSlotPick from "./NoticeSlotPick.vue";
import { NEW_APPLICATION } from "./use-notice-check";

const props = defineProps<{
  view: NoticeCheckView; choice: string; companyName: string; roleName: string; round: string; disabled: boolean;
  manualAs: string; manualAt: string;
}>();
const offer = defineModel<OfferForm | undefined>("offer");
defineEmits<{
  choose: [value: string]; rename: [field: "companyName" | "roleName", value: string]; pick: [value: string];
  time: [field: "as" | "at", value: string];
  cancel: [value: string];
  reply: [option: NoticeSlotOption | undefined, keep?: boolean];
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
  choose: "对方在等你选时间，还没有定下来。可以交给助手来读。",
  round: "通知里不止一轮面试。可以在上面的原文里只留下其中一场，存好后再贴另一场，也可以交给助手来读。",
  old: "只认出了原来的时间，没有新时间。收到新时间后再贴一次，或在上面的原文里补上新时间。",
  sides: "分不清哪个是原来的时间、哪个是新时间，所以没有改。可以在上面的原文里删掉旧时间、只留新时间，或点“交给助手识别”。",
  open: "看不出这场面试最后定在什么时间，所以没有改。等对方确定后再贴一次，或在上面的原文里只留下确定的时间，也可以点“交给助手识别”。",
  ampm: "新时间没有写上午还是下午。请在上面的原文里补上（例如“下午4点”），或点“交给助手识别”。",
} as const;
/** The short form, above fields the user can fill in right here. */
const REASONS = {
  kind: "没有认出这是哪种通知。", time: "时间没有写清楚，或者不止一个。", length: "内容太长。",
  choose: "对方在等你选时间。", round: "通知里不止一轮面试。", old: "只认出了原来的时间，没有新时间。", sides: "分不清哪个是原来的时间、哪个是新时间。",
  open: "看不出最后定在什么时间。", ampm: "新时间没有写上午还是下午。",
} as const;
/** More than this is easier to find by typing. */
const FILTER_FROM = 9;

const found = computed(() => props.view.recognized ? props.view : props.view.manual);
const manual = computed(() => props.view.manual);
/** A saved application to write to; one that is only typed in has nothing to reply from yet. */
const canReply = computed(() => Boolean(props.choice) && props.choice !== NEW_APPLICATION);
/** Where every offered time is in the list, a field to type one in only repeats it. */
const typing = computed(() => {
  const { choose } = props.view;
  // The days of a move have their own fields.
  return !choose || Boolean(choose.link) || choose.unreadable || choose.spans.length > 0 ||
    choose.options.length === 0 && !choose.days?.length;
});
const unnamed = computed(() => props.choice === NEW_APPLICATION && !(props.companyName.trim() && props.roleName.trim()));
const stillToDo = computed(() => !props.choice ? "对照原文选好投递、填上时间，就能保存。"
  : unnamed.value ? "对照原文填上公司、岗位和时间，就能保存。" : "对照原文在下面填上时间，就能保存。");
const options = computed(() => [
  ...(found.value?.applications ?? []).map((item) => ({ value: item.id, label: `${item.companyName} · ${item.roleName}` })),
  { value: NEW_APPLICATION, label: translate("还没有记录，添加一条投递"), always: true },
]);
</script>

<template>
  <p v-if="!view.recognized && !view.manual" class="loop-rule notice-doubt" role="status">
    <Info :size="15" aria-hidden="true" /><span>{{ $t(DOUBTS[view.doubt]) }}</span>
  </p>
  <section v-else class="notice-result">
    <p v-if="manual && !view.choose" role="status">{{ $t(REASONS[manual.doubt]) }} {{ $t(stillToDo) }}</p>
    <p v-else-if="!view.choose" role="status">{{ $t('认出了下面的内容，请对照原文核对。') }}</p>
    <ul v-if="view.recognized && view.update?.warnings.length" class="approval-notes">
      <li v-for="warning in view.update.warnings" :key="warning">
        <TriangleAlert :size="14" aria-hidden="true" /><span>{{ $t(warning) }}</span></li>
    </ul>
    <label><span>{{ $t('哪一条投递') }}</span>
      <DialogSelect :model-value="choice" :options="options" :disabled="disabled" :aria-label="$t('哪一条投递')"
        :placeholder="$t('选一条投递')" :filter="options.length >= FILTER_FROM ? $t('输入公司或岗位名') : undefined"
        @update:model-value="$emit('choose', $event)" /></label>
    <div v-if="choice === NEW_APPLICATION" class="loop-two-column">
      <label><span>{{ $t('公司') }}</span>
        <input :value="companyName" maxlength="200" :disabled="disabled" data-testid="notice-company"
          @input="$emit('rename', 'companyName', ($event.target as HTMLInputElement).value)"></label>
      <label><span>{{ $t('岗位') }}</span>
        <input :value="roleName" maxlength="200" :disabled="disabled" data-testid="notice-role"
          @input="$emit('rename', 'roleName', ($event.target as HTMLInputElement).value)"></label>
    </div>
    <p v-if="unnamed && !manual">{{ $t('填上公司和岗位名就能保存') }}</p>
    <NoticeSlotPick v-if="view.choose" :choose="view.choose" :picked="manualAt" :disabled="disabled" :can-reply="canReply"
      @pick="$emit('time', 'at', $event)" @reply="(option, keep) => $emit('reply', option, keep)" />
    <NoticeManualTime v-if="manual && typing" :manual="manual" :as="manualAs" :at="manualAt" :disabled="disabled"
      @time="(field, value) => $emit('time', field, value)" />
    <NoticeCallOff v-if="view.callOff" :off="view.callOff" :disabled="disabled" @cancel="$emit('cancel', $event)" />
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
