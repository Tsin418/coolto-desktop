<script setup lang="ts">
import { AlignVerticalSpaceAround } from "@lucide/vue";
import { computed } from "vue";

import type { ResumeDraftDetail } from "@desktop/types";
import { translateFormat } from "../i18n/locale";
import { resumeFitOffer } from "../resume-workspace/resume-fit-offer";

/** Offered where the page is not full: a larger layout, which says that the content stays short. */
const props = defineProps<{ draft: ResumeDraftDetail; busy?: boolean }>();
defineEmits<{ fit: []; reset: [] }>();

const offer = computed(() => resumeFitOffer(props.draft));
const text = computed(() => offer.value ? translateFormat(offer.value.text, { percent: offer.value.percent }) : "");
</script>

<template>
  <div v-if="offer" class="resume-drag-instruction resume-fit-notice" data-testid="resume-fit-notice">
    <AlignVerticalSpaceAround :size="14" :stroke-width="1.8" aria-hidden="true" />
    <span>{{ text }}</span>
    <button v-if="offer.action === 'fit'" type="button" :disabled="busy" @click="$emit('fit')">
      {{ $t('适应页面') }}
    </button>
    <button v-else type="button" :disabled="busy" @click="$emit('reset')">{{ $t('还原默认') }}</button>
  </div>
</template>
