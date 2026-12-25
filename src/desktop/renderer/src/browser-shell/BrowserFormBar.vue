<script setup lang="ts">
import { X } from "@lucide/vue";
import { computed, nextTick, ref, useTemplateRef, watch } from "vue";

import type { BrowserFormNotice, BrowserPageFormView } from "@desktop/types";
import { translate, translateFormat } from "../i18n/locale";

const props = defineProps<{
  notice: BrowserFormNotice; next?: BrowserPageFormView["next"] | undefined; askCompany?: boolean | undefined; more?: number | undefined;
  left?: BrowserPageFormView["left"] | undefined; local?: boolean | undefined;
}>();
const emit = defineEmits<{ record: [company?: string]; find: []; fill: []; stop: []; pressed: []; close: [] }>();
const company = ref("");
const companyInput = useTemplateRef<HTMLInputElement>("companyInput");
// The field takes the place of the button that was just pressed.
watch(() => props.askCompany, async (ask) => { if (ask) { await nextTick(); companyInput.value?.focus(); } }, { immediate: true });

const TEXT: Record<BrowserFormNotice, string> = {
  filling: "正在填这张表。填好后在网页上逐项核对。",
  continuing: "接着填写下一页：进度在对话里看，填好后请你核对。",
  next_by_hand: "这一页已核对。请点网页上的「{button}」，到了下一页会接着填。",
  maybe_last: "看不出后面还有没有下一页，点「{button}」可能直接送出申请，所以请你自己点。有下一页会接着填。",
  ready: "填写完成。请检查整张表，再点网页上的提交；提交后记录这次投递。",
  limit: "已经连续填了很多页，先停在这里。需要继续时，再点一次「帮我填这张表」。",
  sent: "页面显示已经投递成功。要记录这次投递吗？",
  waiting: "进到申请表后会自动开始填。不想填了，关掉这条提示就行。",
  other_site: "申请表在另一个网站上。先看一眼网址，没问题就点「帮我填这张表」。",
  press_by_hand: "助手没有替你点「{button}」。你在网页上点一下，它会接着做。",
  other_form: "这像是另一份申请，没有接着填。要填这一份，请点「帮我填这张表」。",
  local_none: "资料里没有能直接填进这张表的内容。请在网页上自己填，提交由你自己点。",
};
const PLACES = {
  top: "按钮在页面顶部。", middle: "按钮在页面中间。", bottom: "按钮在页面底部。", window: "按钮在弹出的窗口里。",
} as const;
const UNFINISHED = "还没填完：核对时还有 {count} 处要你自己处理。处理好、检查整张表后，再点网页上的提交；提交后记录这次投递。";
const UNFINISHED_BUTTON = "还没填完：核对时还有 {count} 处要你自己处理。处理好、检查整张表后，再点网页上的「{button}」送出；之后记录这次投递。";
const LAST_BUTTON = "填写完成。请检查整张表，再点网页上的「{button}」送出；之后记录这次投递。";
const NAMELESS_BUTTON = "网页上标出来的按钮，助手没有替你点。你点一下，它会接着做。";
const QUESTION = "「{question}」由你自己决定，助手没有替你选。你在网页上选好后，它会接着做。";
const NAMELESS_QUESTION = "网页上标出来的这一项由你自己决定，助手没有替你选。你选好后，它会接着做。";
const byHand = computed(() => props.notice === "press_by_hand");
const asksUser = computed(() => byHand.value && props.next?.answers === true);
const unfinished = computed(() => props.notice === "ready" && props.left?.count ? props.left : undefined);
const source = computed(() => unfinished.value ? props.next?.text ? UNFINISHED_BUTTON : UNFINISHED
  : props.notice === "ready" && props.next?.text ? LAST_BUTTON
  : asksUser.value ? props.next?.text ? QUESTION : NAMELESS_QUESTION
  : byHand.value && !props.next?.text ? NAMELESS_BUTTON : TEXT[props.notice]);
const text = computed(() => translateFormat(source.value, {
  button: props.next?.text || translate("下一步"), question: props.next?.text ?? "", count: unfinished.value?.count ?? 0,
}));
/** What is still empty, by name. */
const still = computed(() => {
  const names = props.left?.names ?? [];
  const listed = names.slice(0, 6).join(translate("、"));
  return names.length ? translateFormat(names.length > 6 ? "还空着：{names} 等。" : "还空着：{names}。", { names: listed }) : "";
});
const others = computed(() => byHand.value && props.more ? translateFormat("另外还有 {count} 处也等你处理。", { count: props.more }) : "");
const place = computed(() => props.next?.place && !asksUser.value ? translate(PLACES[props.next.place]) : "");
const asks = computed(() => props.notice === "other_form" || props.notice === "other_site");
const running = computed(() => props.notice === "filling" || props.notice === "continuing");
const records = computed(() => props.notice === "ready" || props.notice === "sent");
</script>

<template>
  <div class="form-bar no-drag" role="status">
    <form v-if="askCompany" class="form-bar-company" @submit.prevent="emit('record', company.trim())">
      <label for="form-bar-company">{{ $t('这个岗位没写公司名，填上就能记录。') }}</label>
      <input id="form-bar-company" ref="companyInput" v-model="company" maxlength="300" required autocomplete="off" :placeholder="$t('公司名')">
      <button class="form-bar-record" type="submit" :disabled="!company.trim()">{{ $t('记录投递') }}</button>
    </form>
    <span v-else>{{ text }}<span v-if="place" class="form-bar-place">{{ place }}</span><span v-if="still" class="form-bar-place">{{ still }}</span><span v-if="local" class="form-bar-place">{{ $t('没有连接模型，只填了资料里现成的栏。') }}</span><span v-if="others" class="form-bar-place">{{ others }}</span></span>
    <button v-if="records && !askCompany" class="form-bar-record" type="button" @click="emit('record')">{{ $t('我已提交，记录投递') }}</button>
    <button v-if="running" class="form-bar-find" type="button" @click="emit('stop')">{{ $t('停止') }}</button>
    <button v-if="asks" class="form-bar-record" type="button" @click="emit('fill')">{{ $t('帮我填这张表') }}</button>
    <button v-if="next?.text || byHand" :class="byHand ? 'form-bar-record' : 'form-bar-find'" type="button" @click="emit('find')">{{ $t(asksUser ? '找到这一项' : '找到按钮') }}</button>
    <button v-if="byHand" class="form-bar-find" type="button" @click="emit('pressed')">{{ $t(asksUser ? '选好了，继续' : '点好了，继续') }}</button>
    <button class="form-bar-close" type="button" :aria-label="$t('关闭提示')" :title="$t('关闭提示')" @click="emit('close')">
      <X :size="16" :stroke-width="1.9" aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped>
.form-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; min-height: 44px; padding: 6px 10px 6px 14px;
  border-bottom: 1px solid var(--browser-hairline); color: var(--text); font-size: 13px; line-height: 1.5; }
.form-bar > span { flex: 1; min-width: 200px; }
.form-bar-place { margin-inline-start: 0.3em; }
.form-bar button { display: inline-flex; flex: none; align-items: center; justify-content: center; height: 32px; padding: 0 12px;
  border: 0; border-radius: 8px; background: transparent; color: var(--text); cursor: pointer; font: 600 13px/1 var(--font-ui); }
.form-bar .form-bar-record { background: var(--browser-solid); color: var(--browser-on-solid); }
.form-bar .form-bar-record:hover { background: color-mix(in srgb, var(--browser-solid) 86%, var(--muted)); }
.form-bar .form-bar-find { border: 1px solid var(--browser-hairline); }
.form-bar .form-bar-find:hover { background: var(--surface-hover); }
.form-bar .form-bar-close { width: 28px; height: 28px; padding: 0; color: var(--text-soft); }
.form-bar .form-bar-close:hover { background: var(--surface-hover); }
.form-bar-company { display: flex; flex: 1; flex-wrap: wrap; align-items: center; gap: 6px 10px; min-width: 200px; }
.form-bar-company input { flex: 1 1 140px; max-width: 320px; height: 32px; padding: 0 10px; border: 1px solid var(--browser-hairline);
  border-radius: 8px; background: transparent; color: var(--text); font: 13px var(--font-ui); }
.form-bar button:disabled { opacity: .7; cursor: default; }
.form-bar input:focus-visible, .form-bar button:focus-visible { outline: 2px solid var(--browser-accent); outline-offset: 1px; }
</style>
