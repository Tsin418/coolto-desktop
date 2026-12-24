<script setup lang="ts">
import { computed, onMounted, ref } from "vue";

import { presetById } from "./ai-provider-presets";
import type { AiProviderForm } from "./use-ai-provider-form";

const props = defineProps<{ form: AiProviderForm; placeholder: string; describedBy?: string | undefined; autofocus?: boolean }>();
const emit = defineEmits<{ pasted: [event: ClipboardEvent]; settled: [] }>();
const { apiKey, candidates, recognised, service, step } = props.form;
const recognisedName = computed(() => recognised.value ? presetById(service.value)?.label : undefined);
const field = ref<HTMLInputElement>();
onMounted(() => { if (props.autofocus) field.value?.focus(); });
</script>

<template>
  <div class="provider-key-field">
    <label>
      <span>{{ $t('API Key') }}</span>
      <input
        ref="field"
        v-model="apiKey"
        type="password"
        name="llm-api-key"
        autocomplete="off"
        spellcheck="false"
        data-settings-initial-focus
        :readonly="Boolean(step)"
        :aria-describedby="describedBy"
        :placeholder="placeholder"
        @paste="emit('pasted', $event)"
        @change="emit('settled')"
      >
    </label>
    <p v-if="recognisedName" class="ai-provider-note" role="status">
      <span>{{ $tf('看起来是 {name} 的 Key，已经选好。', { name: $t(recognisedName) }) }}</span>
    </p>
    <div v-else-if="candidates.length" class="provider-choices" role="group" :aria-label="$t('这个 Key 是哪家的？')">
      <span>{{ $t('这个 Key 是哪家的？') }}</span>
      <div>
        <button
          v-for="id in candidates"
          :key="id"
          class="provider-choice"
          type="button"
          :aria-pressed="id === service"
          :disabled="Boolean(step)"
          @click="form.choose(id)"
        >
          {{ $t(presetById(id)?.label ?? id) }}
        </button>
      </div>
      <small>{{ $t('好几家的 Key 长得一样，Coolto 不会拿它去逐家试。') }}</small>
    </div>
  </div>
</template>
