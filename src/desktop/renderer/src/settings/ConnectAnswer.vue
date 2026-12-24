<script setup lang="ts">
import { CircleAlert, CircleCheck, LoaderCircle, TriangleAlert } from "@lucide/vue";
import { computed, ref, watch } from "vue";

import { translate, translateFormat, translateLines } from "../i18n/locale";
import { providerName } from "./ai-provider-presets";
import type { AiProviderForm } from "./use-ai-provider-form";

/** What connecting is doing, how it ended, and the way on when it did not work. */
const props = defineProps<{ form: AiProviderForm; /** Something waits for the model to work. */ waiting?: boolean }>();
const emit = defineEmits<{ saveAnyway: []; goOn: [] }>();
const { canSaveAnyway, connected, error, replacesKey, step } = props.form;

const progress = computed(() => {
  const now = step.value;
  if (!now) return "";
  if (now.step === "models") return translate("正在读取可用的模型…");
  if (now.step === "save") return translate("正在保存…");
  return now.modelId ? translateFormat("正在测试 {model}…", { model: now.modelId }) : translate("正在测试…");
});
const result = computed(() => connected.value && translateFormat(
  connected.value.untested ? "已保存 {name} · {model}，还没有测试通过。"
    : connected.value.switched ? "已切换到 {name} · {model}" : "已连接 {name} · {model}",
  { name: translate(providerName(connected.value.baseUrl)), model: connected.value.modelId }));
// The buttons are the last thing in a scrolling page, so what they answer may be below its edge.
const answer = ref<HTMLElement>();
watch([connected, error, () => Boolean(step.value), () => props.waiting], () => answer.value?.scrollIntoView?.({ block: "nearest" }), { flush: "post" });
</script>

<template>
  <div ref="answer" class="ai-provider-answer">
    <div role="status">
      <p v-if="progress" class="ai-provider-note">
        <LoaderCircle class="spin" :size="15" aria-hidden="true" /><span>{{ progress }}</span>
      </p>
      <p
        v-else-if="connected"
        class="ai-provider-note"
        :class="connected.warning || connected.untested ? 'is-limited' : 'is-ok'"
        data-testid="ai-provider-test-result"
      >
        <TriangleAlert v-if="connected.warning || connected.untested" :size="15" aria-hidden="true" />
        <CircleCheck v-else :size="15" aria-hidden="true" />
        <span>{{ result }}<template v-if="connected.warning">{{ `\n${translateLines(connected.warning)}` }}</template></span>
      </p>
    </div>
    <p v-if="error" class="ai-provider-note is-failed" role="alert" data-testid="ai-provider-error">
      <CircleAlert :size="15" aria-hidden="true" /><span>{{ translateLines(error) }}</span>
    </p>
    <button v-if="canSaveAnyway && !step" class="small-secondary-button" type="button" @click="emit('saveAnyway')">
      {{ replacesKey ? $t('仍然保存，换掉原来的 Key') : $t('仍然保存') }}
    </button>
    <button v-if="step && step.step !== 'save'" class="small-secondary-button" type="button" @click="form.stop">{{ $t('取消') }}</button>
    <button v-if="waiting && connected" class="small-secondary-button" type="button" @click="emit('goOn')">{{ $t('继续刚才的操作') }}</button>
  </div>
</template>
