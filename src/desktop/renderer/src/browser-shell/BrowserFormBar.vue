<script setup lang="ts">
import { X } from "@lucide/vue";
import { computed } from "vue";

import type { BrowserFormNotice } from "@desktop/types";
import { translate } from "../i18n/locale";

const props = defineProps<{ notice: BrowserFormNotice }>();
const emit = defineEmits<{ record: []; close: [] }>();

const TEXT: Record<BrowserFormNotice, string> = {
  continuing: "接着填写下一页：进度在对话里看，填好后请你核对。",
  next_by_hand: "这一页已核对。请点网页上的「下一步」，到了下一页会接着填。",
  ready: "填写完成。请检查整张表，再点网页上的提交；提交后记录这次投递。",
  limit: "已经连续填了很多页，先停在这里。需要继续时，再点一次「帮我填这张表」。",
  sent: "页面显示已经投递成功。要记录这次投递吗？",
};
const text = computed(() => translate(TEXT[props.notice]));
const records = computed(() => props.notice === "ready" || props.notice === "sent");
</script>

<template>
  <div class="form-bar no-drag" role="status">
    <span>{{ text }}</span>
    <button v-if="records" class="form-bar-record" type="button" @click="emit('record')">{{ $t('我已提交，记录投递') }}</button>
    <button class="form-bar-close" type="button" :aria-label="$t('关闭提示')" :title="$t('关闭提示')" @click="emit('close')">
      <X :size="16" :stroke-width="1.9" aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped>
.form-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; min-height: 44px; padding: 6px 10px 6px 14px;
  border-bottom: 1px solid var(--browser-hairline); color: var(--text); font-size: 13px; line-height: 1.5; }
.form-bar > span { flex: 1; min-width: 200px; }
.form-bar button { display: inline-flex; flex: none; align-items: center; justify-content: center; height: 32px; padding: 0 12px;
  border: 0; border-radius: 8px; background: transparent; color: var(--text); cursor: pointer; font: 600 13px/1 var(--font-ui); }
.form-bar .form-bar-record { background: var(--browser-solid); color: var(--browser-on-solid); }
.form-bar .form-bar-record:hover { background: color-mix(in srgb, var(--browser-solid) 86%, var(--muted)); }
.form-bar .form-bar-close { width: 28px; height: 28px; padding: 0; color: var(--text-soft); }
.form-bar .form-bar-close:hover { background: var(--surface-hover); }
.form-bar button:focus-visible { outline: 2px solid var(--browser-accent); outline-offset: 1px; }
</style>
