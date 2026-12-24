<script setup lang="ts">
import { AlignVerticalSpaceAround } from "@lucide/vue";
import { computed } from "vue";

import type { ResumeDraftDetail } from "@desktop/types";
import { joinSentences, translateFormat } from "../i18n/locale";
import { resumeFitOffer } from "../resume-workspace/resume-fit-offer";
import { resumeUsableNote } from "../resume-workspace/resume-usable-note";

/** What the page still lacks, in one line, with a larger layout where the content is short. */
const props = defineProps<{ draft: ResumeDraftDetail; busy?: boolean }>();
defineEmits<{ fit: []; reset: [] }>();

const offer = computed(() => resumeFitOffer(props.draft));
const text = computed(() => {
  const note = resumeUsableNote(props.draft);
  if (!offer.value || (note && offer.value.plain)) return note;
  return joinSentences(translateFormat(offer.value.text, { percent: offer.value.percent }), note);
});
</script>

<template>
  <div v-if="text" class="resume-drag-instruction resume-fit-notice" data-testid="resume-fit-notice">
    <AlignVerticalSpaceAround :size="14" :stroke-width="1.8" aria-hidden="true" />
    <span>{{ text }}</span>
    <button v-if="offer?.action === 'fit'" type="button" :title="$t('放大字号和间距，让版面更匀称')" :disabled="busy" @click="$emit('fit')">
      {{ $t('适应页面') }}
    </button>
    <button v-else-if="offer" type="button" :disabled="busy" @click="$emit('reset')">{{ $t('还原默认') }}</button>
  </div>
</template>
