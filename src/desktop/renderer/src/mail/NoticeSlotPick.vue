<script setup lang="ts">
import { MessageSquareReply, TriangleAlert } from "@lucide/vue";
import { computed } from "vue";

import type { NoticeChooseView, NoticeSlotOption } from "@desktop/types";
import { clockOfDay } from "../app/own-time-value";
import { translate, translateFormat } from "../i18n/locale";

/** The times an employer leaves to choose from; the user picks, nothing is chosen for them. */
const props = defineProps<{ choose: NoticeChooseView; picked: string; disabled: boolean; canReply: boolean }>();
defineEmits<{ pick: [at: string]; reply: [option: NoticeSlotOption | undefined, keep?: boolean] }>();

const moving = computed(() => props.choose.kind === "move");
/** A time of a day they named without a clock is chosen as well. */
const chosen = computed(() => props.choose.options.find((item) => item.at === props.picked) ??
  (props.choose.days?.includes(props.picked.slice(0, 10)) ? { at: props.picked } : undefined));
const clockOn = (day: string): string => props.picked.startsWith(day) ? props.picked.slice(11, 16) : "";
const span = computed(() => props.choose.spans
  .map(({ from, to }) => `${clockOfDay(from)}–${to.slice(11)}`).join(translate("、")));
const lead = computed(() => {
  const { kind, options, spans, days } = props.choose;
  if (kind === "move") {
    return translate(options.length ? "对方想改时间。可以的话点一个：" : days?.length
      ? "对方想改到下面的日子。可以的话填上几点：" : "对方想改时间。原文的新时间读不准，请在下面填：");
  }
  if (kind === "link") return translate("对方让你到链接里自己选时间。保存后记成一条待办，约好后在「今天」填时间。");
  if (spans.length && kind !== "window") return translateFormat("对方在等你选时间，点一个。{span} 这段只列了不冲突的整点。", { span: span.value });
  if (spans.length) {
    return translateFormat(options.length ? "对方给的是 {span}。下面是这段里不冲突的整点，点一个："
      : "对方给的是 {span}，除去已记的面试，没有排得开的时间了。", { span: span.value });
  }
  return translate(kind === "zone" ? "原文的时间不止一种算法，问清楚是哪一种，再点一个："
    : options.length === 1 ? "这个时间还没有定下来。合适就点它：" : "对方在等你选时间，点一个：");
});
const clash = ({ clash: found }: NoticeSlotOption): string => found ? translateFormat(
  found.overlaps ? "和{company}的面试时间重叠（{time}）" : "和{company}的面试间隔不到 30 分钟（{time}）",
  { company: found.company, time: clockOfDay(found.at) }) : "";
</script>

<template>
  <div class="slot-pick" data-testid="notice-slots">
    <p role="status">{{ lead }}</p>
    <p v-if="moving" class="slot-current" data-testid="notice-move-current">
      {{ choose.current ? $tf('原来的时间（{time}）在你答应之前仍然有效。', { time: clockOfDay(choose.current) })
        : $t('原来的时间在你答应之前仍然有效。') }}</p>
    <p v-if="choose.due">{{ $tf('要在 {time} 前约好。', { time: clockOfDay(choose.due) }) }}</p>
    <ul v-if="choose.options.length" :aria-label="$t('可选时间（按你电脑的时间）')">
      <li v-for="(option, index) in choose.options" :key="`${option.at} ${index}`">
        <button type="button" class="slot-option" :aria-pressed="picked === option.at" :disabled="disabled"
          data-testid="notice-slot" @click="$emit('pick', option.at)">
          <strong>{{ clockOfDay(option.at) }}</strong>
          <span v-if="option.theirs && option.offset">{{ $tf('对方写的：{time}，按 {offset} 算', { time: option.theirs, offset: option.offset }) }}</span>
          <span v-else-if="option.theirs">{{ $tf('对方写的：{time}', { time: option.theirs }) }}</span>
          <span v-if="option.clash" class="slot-clash"><TriangleAlert :size="13" aria-hidden="true" />{{ clash(option) }}</span>
          <span v-else>{{ $t('不冲突') }}</span>
        </button>
      </li>
    </ul>
    <label v-for="day in choose.days" :key="day" class="slot-day">
      <span>{{ clockOfDay(day) }}</span>
      <input type="time" :value="clockOn(day)" :disabled="disabled" :aria-label="$tf('{day} 几点', { day: clockOfDay(day) })"
        data-testid="notice-move-clock" @change="($event.target as HTMLInputElement).value &&
          $emit('pick', `${day}T${($event.target as HTMLInputElement).value}`)">
    </label>
    <p v-if="choose.options.some((option) => option.theirs)">{{ $t('时间按你的电脑显示。') }}</p>
    <p v-if="choose.unreadable">{{ $t('还有读不准的时间没有列出来，请对照原文。') }}</p>
    <div v-if="choose.options.length || moving" class="slot-replies">
      <template v-if="canReply">
        <button v-if="chosen" type="button" class="small-secondary-button" :disabled="disabled" data-testid="notice-slot-confirm"
          @click="$emit('reply', chosen)"><MessageSquareReply :size="14" aria-hidden="true" />{{ $t(moving ? '写同意的回复' : '写确认回复') }}</button>
        <button v-if="moving && choose.current" type="button" class="small-secondary-button" :disabled="disabled" data-testid="notice-move-keep"
          @click="$emit('reply', undefined, true)">{{ $t('原来的时间更好') }}</button>
        <button v-if="choose.kind !== 'zone'" type="button" class="small-secondary-button" :disabled="disabled" data-testid="notice-slot-none"
          @click="$emit('reply', undefined)">{{ $t(moving ? '另提时间' : '都不合适，改个时间') }}</button>
      </template>
      <p v-else>{{ $t('记下这条投递后，才能在这里写回复。') }}</p>
    </div>
  </div>
</template>

<style scoped>
.slot-pick { display: grid; gap: 8px; }
.slot-pick p { margin: 0; color: var(--text-soft); font-size: .8125rem; }
.slot-pick ul { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
.slot-option { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; width: 100%; padding: 9px 12px;
  border: 1px solid var(--border); border-radius: 10px; background: transparent; color: var(--text); text-align: left;
  font-size: .8125rem; cursor: pointer; }
.slot-option[aria-pressed="true"] { border-color: var(--text); box-shadow: inset 0 0 0 1px var(--text); }
.slot-option:hover:not(:disabled) { background: var(--surface); }
.slot-option span { color: var(--text-soft); }
.slot-option .slot-clash { display: inline-flex; align-items: center; gap: 4px; color: var(--warning); }
.slot-day { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: .8125rem; }
.slot-pick .slot-current { color: var(--text); font-weight: 600; }
.slot-replies { display: flex; flex-wrap: wrap; gap: 8px; }
.slot-replies button { display: inline-flex; align-items: center; gap: 5px; }
</style>
