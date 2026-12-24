<script setup lang="ts">
import { computed, ref } from "vue";

import { providerName } from "./ai-provider-presets";
import { isConnected } from "./connect-provider";
import type { AiProviderForm } from "./use-ai-provider-form";

/** The services with a key on this computer. One is in use; changing it needs no key. */
const props = defineProps<{ form: AiProviderForm }>();
const emit = defineEmits<{ use: [baseUrl: string] }>();
const { saved, step } = props.form;
const asked = ref<string>();
const services = computed(() => {
  const view = saved.value;
  if (!view) return [];
  return [...isConnected(view) ? [{ ...view, active: true }] : [], ...(view.others ?? []).map((item) => ({ ...item, active: false }))];
});
/** Forgetting a key cannot be undone, so the first press only asks. */
function forget(baseUrl: string): void {
  if (asked.value !== baseUrl) { asked.value = baseUrl; return; }
  asked.value = undefined;
  void props.form.forget(baseUrl);
}
</script>

<template>
  <section v-if="services.length" class="saved-providers" :aria-label="$t('已连接的服务')">
    <ul>
      <li v-for="item in services" :key="item.baseUrl">
        <span class="saved-provider-name">
          <strong>{{ $t(providerName(item.baseUrl)) }}</strong>
          <small>{{ item.modelId }}</small>
        </span>
        <span v-if="item.active" class="saved-provider-active">{{ $t('使用中') }}</span>
        <button v-else class="small-secondary-button" type="button" :disabled="Boolean(step)" @click="emit('use', item.baseUrl)">
          {{ $t('切换到它') }}
        </button>
        <button class="small-secondary-button danger-text" type="button" :disabled="Boolean(step)" @click="forget(item.baseUrl)">
          {{ asked === item.baseUrl ? $t('确认移除') : $t('移除') }}
        </button>
      </li>
    </ul>
  </section>
</template>
