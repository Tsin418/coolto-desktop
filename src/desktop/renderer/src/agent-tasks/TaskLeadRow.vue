<script setup lang="ts">
import { ExternalLink } from "@lucide/vue";

import type { AgentTaskLeadView } from "@desktop/types";

defineProps<{ lead: AgentTaskLeadView; busy: boolean }>();
defineEmits<{ openPage: []; save: []; openJob: []; apply: []; dismiss: []; restore: [] }>();
</script>

<template>
  <li class="lead-row" :data-lead-id="lead.id">
    <div class="lead-copy">
      <button class="lead-title" type="button" :title="$t('打开招聘页')" @click="$emit('openPage')">
        {{ lead.role }}<ExternalLink :size="13" :stroke-width="1.8" aria-hidden="true" />
      </button>
      <small>{{ lead.company }} · {{ lead.location || $t('地点未注明') }}<template v-if="lead.state === 'closed'"> · {{ $t('已下线') }}</template></small>
      <p v-if="lead.rationale">{{ lead.rationale }}</p>
    </div>
    <span v-if="lead.score !== null" class="lead-score" :class="{ matched: lead.shortlisted }">{{ $tf('{score} 分', { score: lead.score }) }}</span>
    <div class="lead-actions">
      <button v-if="lead.dismissed" class="small-secondary-button" type="button" :disabled="busy" @click="$emit('restore')">{{ $t('恢复') }}</button>
      <template v-else>
        <button v-if="lead.state !== 'closed'" :class="lead.shortlisted ? 'small-primary-button' : 'small-secondary-button'" type="button" :disabled="busy" @click="$emit('apply')">{{ $t('去投递') }}</button>
        <button v-if="lead.savedJdId" class="small-secondary-button" type="button" :disabled="busy" @click="$emit('openJob')">{{ $t('查看岗位') }}</button>
        <button v-else class="small-secondary-button" type="button" :disabled="busy" @click="$emit('save')">{{ $t('存为岗位') }}</button>
        <button class="small-secondary-button" type="button" :disabled="busy" @click="$emit('dismiss')">{{ $t('不感兴趣') }}</button>
      </template>
    </div>
  </li>
</template>

<style scoped>
.lead-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px 14px; padding: 13px 0; border-bottom: 1px solid var(--border); }
.lead-copy { display: grid; gap: 4px; min-width: 0; }
.lead-title { display: inline-flex; align-items: center; gap: 6px; width: fit-content; max-width: 100%; padding: 0; border: 0;
  background: transparent; color: var(--text); font-weight: 600; text-align: left; overflow-wrap: anywhere; cursor: pointer; }
.lead-title:hover { text-decoration: underline; text-underline-offset: 3px; }
.lead-title:focus-visible { outline: 2px solid var(--text); outline-offset: 2px; border-radius: 4px; }
.lead-title svg { flex: none; color: var(--muted); }
.lead-copy small { color: var(--muted); font-size: 12px; }
.lead-copy p { margin: 2px 0 0; color: var(--text-soft); font-size: 13px; line-height: 1.55; overflow-wrap: anywhere; }
.lead-score { color: var(--muted); font-size: 13px; white-space: nowrap; } .lead-score.matched { color: var(--text); font-weight: 600; }
.lead-actions { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 8px; }
.lead-actions .small-primary-button { min-height: 28px; padding: 0 12px; border-radius: 7px; font-size: 12px; }
</style>
