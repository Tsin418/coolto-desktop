<script setup lang="ts">
import { Copy } from "@lucide/vue";
import { computed, onMounted, ref } from "vue";

import { desktopApi } from "../lib/desktop-api";

interface SavedAnswer { id: string; question: string; answer: string; expired?: boolean; siteScope?: readonly string[] }
const props = defineProps<{ url: string | null }>();
defineEmits<{ copy: [text: string] }>();

const saved = ref<readonly SavedAnswer[]>([]);
/** "Why us?" for one company must not be pasted into the form of another. */
const answers = computed(() => {
  const host = URL.canParse(props.url ?? "") ? new URL(props.url!).hostname : "";
  return saved.value.filter(({ expired, siteScope }) => !expired &&
    (!siteScope?.length || siteScope.some((site) => host === site || host.endsWith(`.${site}`))));
});

onMounted(async () => {
  // The page with the saved answers is made elsewhere; without it there is nothing to show here.
  const api = (desktopApi as unknown as { answers?: { list(): Promise<SavedAnswer[]> } }).answers;
  saved.value = await api?.list().catch(() => []) ?? [];
});
</script>

<template>
  <details v-if="answers.length" class="apply-section apply-answers">
    <summary>{{ $t('常用回答') }}<small>{{ $tf('{count} 条，填表时点一下就能复制', { count: answers.length }) }}</small></summary>
    <ul>
      <li v-for="item in answers" :key="item.id">
        <div><strong>{{ item.question }}</strong><p>{{ item.answer }}</p></div>
        <button class="apply-icon" type="button" :aria-label="$tf('复制“{question}”的回答', { question: item.question })" :title="$t('复制')" @click="$emit('copy', item.answer)">
          <Copy :size="14" aria-hidden="true" />
        </button>
      </li>
    </ul>
  </details>
</template>
