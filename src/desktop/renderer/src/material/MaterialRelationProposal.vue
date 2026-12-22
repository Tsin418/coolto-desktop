<script setup lang="ts">
import { computed } from "vue";

import type { MaterialRelationProposalView } from "@desktop/types/material";
import type { MaterialExperiences } from "./use-material-experiences";

const props = defineProps<{
  proposal: MaterialRelationProposalView;
  experiences: MaterialExperiences;
  busy?: boolean;
}>();
const emit = defineEmits<{ approve: []; reject: [] }>();
const canDecide = computed(() => props.proposal.status === "pending");
</script>

<template>
  <section class="material-relation-proposal" aria-labelledby="material-relation-title">
    <h3 id="material-relation-title">{{ $t('确认关联到这些经历？') }}</h3>
    <ul>
      <li v-for="experienceId in proposal.experienceIds" :key="experienceId">
        {{ experiences.title(experienceId) }}
        <small v-if="experiences.dates(experienceId)">{{ experiences.dates(experienceId) }}</small>
      </li>
    </ul>
    <p v-if="proposal.status === 'needs_user_decision'" role="alert">
      {{ $t('没能确认关联是否全部保存。为避免重复写入，已停在这里，请在上面的“关联经历”里核对。') }}
    </p>
    <div v-else class="material-action-row">
      <button class="secondary-button" type="button" :disabled="busy || !canDecide" @click="emit('reject')">{{ $t('取消') }}</button>
      <button class="primary-button" type="button" :disabled="busy || !canDecide" @click="emit('approve')">{{ busy ? $t('正在保存…') : $t('确认关联') }}</button>
    </div>
  </section>
</template>

<style scoped>
.material-relation-proposal { display: grid; gap: 10px; padding: 14px; border-radius: 12px; background: var(--surface); }
.material-relation-proposal h3 { margin: 0; font-size: 12px; }
.material-relation-proposal p { margin: 0; color: var(--text-soft); font-size: 12px; line-height: 1.5; }
.material-relation-proposal ul { display: grid; gap: 4px; margin: 0; padding-left: 18px; color: var(--text-soft); font-size: 12px; overflow-wrap: anywhere; }
.material-relation-proposal small { margin-left: 6px; color: var(--muted); font-size: 11px; }
.material-action-row { display: flex; justify-content: flex-end; gap: 8px; }
</style>
