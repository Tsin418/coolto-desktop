<script setup lang="ts">
import { ArrowRight, CircleAlert, CircleCheck, Sparkles } from "@lucide/vue";
import { computed } from "vue";

import type { EmptyStateStage } from "../app/empty-state-stage";
import { STAGE_COPY, STAGE_SUGGESTIONS, type HomeAction, type Suggestion } from "../app/empty-state-suggestions";
import { labelled } from "../chat/request-label";
import { translateSentences } from "../i18n/host-sentences";
import { translate, translateFormat } from "../i18n/locale";

const props = defineProps<{
  stage: EmptyStateStage;
  /** The job the user can apply to next. */
  jobTitle?: string | undefined;
  notice?: { text: string; failed: boolean } | undefined;
}>();
const emit = defineEmits<{
  usePrompt: [prompt: string];
  draftPrompt: [prompt: string];
  action: [action: HomeAction];
}>();

const suggestions = computed(() => STAGE_SUGGESTIONS[props.stage]);
const label = (item: Suggestion): string => item.title.includes("{title}")
  ? translateFormat(item.title, { title: props.jobTitle ?? translate("这个岗位") }) : translate(item.title);

function run(item: Suggestion): void {
  if (item.action) emit("action", item.action);
  else if (item.draft) emit("draftPrompt", translateSentences(item.draft));
  else if (item.prompt) {
    const text = translateSentences(item.prompt);
    emit("usePrompt", item.asked ? labelled(text, item.asked) : text);
  }
}
</script>

<template>
  <div class="empty-state">
    <div class="empty-symbol" aria-hidden="true">
      <Sparkles :size="25" :stroke-width="1.55" />
    </div>
    <h1>{{ $t(STAGE_COPY[stage].title) }}</h1>
    <p v-if="STAGE_COPY[stage].description">{{ $t(STAGE_COPY[stage].description) }}</p>
    <div
      class="suggestion-list"
      :class="{ 'is-three-column': stage === 'active_search' }"
    >
      <button
        v-for="item in suggestions"
        :key="item.title"
        class="suggestion-card"
        :class="{ 'is-primary': item.primary }"
        type="button"
        @click="run(item)"
      >
        <component
          :is="item.icon"
          :size="16"
          :stroke-width="1.7"
          aria-hidden="true"
        />
        <span>{{ label(item) }}</span>
        <ArrowRight
          class="suggestion-arrow"
          :size="15"
          :stroke-width="1.7"
          aria-hidden="true"
        />
      </button>
    </div>
    <div class="home-notice" role="status">
      <template v-if="notice">
        <CircleAlert v-if="notice.failed" class="is-failed" :size="15" aria-hidden="true" />
        <CircleCheck v-else :size="15" aria-hidden="true" />
        <span>{{ notice.text }}</span>
      </template>
    </div>
  </div>
</template>
