<script setup lang="ts">
import { Plus, X } from "@lucide/vue";

import { freeSlots, slotClash } from "../../../../reply/reply-slots.js";
import { timeText, zoneText } from "../../../../reply/reply-time.js";
import type { AskItem, ReplyTime } from "../../../../reply/reply-types.js";
import { resolveInstant, wallTimeOf } from "../../../../tracker/zoned-instant.js";
import { appLocale, translate, translateFormat } from "../i18n/locale";
import { ASK_LABELS } from "./reply-labels";
import type { Reply } from "./use-reply";

/** What can be chosen for the one kind of reply on screen. */
const props = defineProps<{ reply: Reply }>();
const { kind, slots, asked, extendTo, wanted, terms, data, zone } = props.reply;

const wall = (at: number) => wallTimeOf(new Date(at).toISOString(), zone.value);
const zoneName = () => zoneText(zone.value, slots.value[0]?.start ?? Date.now(), appLocale.value === "zh-CN" ? "zh" : "en");
const minutes = () => (props.reply.interview.value?.durationMinutes ?? 60) * 60_000;

/** A warning only: the user may know better than what is written down. */
function clash(slot: ReplyTime): string {
  const found = slotClash(slot, zone.value, data.value?.interviews ?? [], props.reply.interview.value?.id);
  if (!found) return "";
  const { scheduledAt, applicationId } = found.interview;
  const what = {
    name: data.value?.names.get(applicationId) ?? translate("另一场"),
    time: timeText(Date.parse(scheduledAt!), zone.value, appLocale.value === "zh-CN" ? "zh" : "en"),
  };
  return found.overlaps ? translateFormat("和已记下的面试撞了：{name}，{time}", what)
    : translateFormat("离已记下的面试不到 30 分钟：{name}，{time}", what);
}
function move(index: number, event: Event): void {
  const start = resolveInstant((event.target as HTMLInputElement).value, zone.value);
  if (!Number.isFinite(start)) return;
  slots.value = slots.value.map((slot, at): ReplyTime => at === index ? { start, end: start + slot.end - slot.start } : slot);
}
function add(): void {
  const last = Math.max(Date.now(), ...slots.value.map((slot) => slot.start));
  // The next free one; where no hour suits both zones, a day later for the user to change.
  const [free] = freeSlots({
    now: last, zone: zone.value, deviceZone: props.reply.deviceZone, minutes: minutes() / 60_000,
    interviews: data.value?.interviews ?? [], refused: props.reply.request.proposed?.refused,
  });
  const start = last + 86_400_000;
  slots.value = [...slots.value, free ?? { start, end: start + minutes() }];
}
const remove = (index: number) => { slots.value = slots.value.filter((_, at) => at !== index); };
function toggle(item: AskItem): void {
  asked.value = asked.value.includes(item) ? asked.value.filter((own) => own !== item) : [...asked.value, item];
}
</script>

<template>
  <fieldset v-if="kind === 'times'" class="reply-times">
    <legend>{{ $tf('你有空的时间（{zone}）', { zone: zoneName() }) }}</legend>
    <template v-for="(slot, index) in slots" :key="index">
      <div class="reply-time">
        <input type="datetime-local" :value="wall(slot.start)" :aria-label="$tf('第 {count} 个时间', { count: index + 1 })"
          @change="move(index, $event)">
        <button type="button" class="icon-button" :aria-label="$t('去掉这个时间')" :title="$t('去掉这个时间')" @click="remove(index)">
          <X :size="15" aria-hidden="true" /></button>
      </div>
      <p v-if="clash(slot)" class="reply-clash" role="status">{{ clash(slot) }}</p>
    </template>
    <button v-if="slots.length < 5" type="button" class="loop-inline-action" @click="add">
      <Plus :size="14" aria-hidden="true" />{{ $t('加一个时间') }}</button>
    <p class="reply-note">{{ $t('先按工作日、避开已记下的面试排的；节假日和别的安排请自己看一下。') }}</p>
  </fieldset>
  <fieldset v-else-if="kind === 'ask'">
    <legend>{{ $t('想问什么') }}</legend>
    <div class="reply-checks">
      <label v-for="(label, item) in ASK_LABELS" :key="item">
        <input type="checkbox" :checked="asked.includes(item)" @change="toggle(item)">{{ $t(label) }}</label>
    </div>
  </fieldset>
  <template v-else-if="kind === 'negotiate'">
    <label class="reply-field"><span>{{ $t('你期望的薪资（不填就留空位）') }}</span>
      <input v-model="wanted" maxlength="100" data-testid="reply-wanted" :placeholder="$t('例如：税前 30,000 元/月')"></label>
    <p v-if="!wanted.trim()" class="reply-note">{{ $t('发之前把回复里的 ____ 换成你的数字。') }}</p>
    <div v-if="data?.application.offer && (data.application.offer.salary !== null || data.application.offer.totalPackage !== null)"
      class="reply-checks">
      <label><input v-model="terms.salary" type="checkbox">{{ $t('写上记下的薪资') }}</label>
    </div>
  </template>
  <label v-else-if="kind === 'extend'" class="reply-field">
    <span>{{ $t('想延到哪天（可以不填）') }}</span>
    <input v-model="extendTo" type="date" :min="data?.application.offer?.replyBy ?? undefined" max="9999-12-31">
  </label>
  <div v-else-if="kind === 'accept' && (data?.application.offer?.salary != null || data?.application.offer?.startDate)"
    class="reply-checks">
    <label v-if="data.application.offer.salary !== null"><input v-model="terms.salary" type="checkbox">{{ $t('写上记下的薪资') }}</label>
    <label v-if="data.application.offer.startDate"><input v-model="terms.start" type="checkbox">{{ $t('写上记下的入职日期') }}</label>
  </div>
</template>
