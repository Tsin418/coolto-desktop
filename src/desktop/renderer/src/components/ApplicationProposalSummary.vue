<script setup lang="ts">
import type { ApplicationWriteProposal } from "@desktop/types";
import { translate } from "../i18n/locale";
import { jobOptionLabel } from "../job-assets/job-repository-labels";
import { STATUS_LABELS } from "../tracker/application-labels";
import { dayTime } from "../tracker/schedule-time";

defineProps<{ proposal: ApplicationWriteProposal }>();

function resumeName(resume: ApplicationWriteProposal["resume"]): string {
  if (!resume) return translate("没有用到简历");
  return resume.file ? `${resume.title} · ${translate("原始文件")}` : resume.title;
}

function jobName(jd: ApplicationWriteProposal["jd"]): string {
  return jd ? jobOptionLabel(jd) : "";
}
</script>

<template>
  <div class="application-proposal-summary">
    <dl>
      <div><dt>{{ $t('公司 / 岗位') }}</dt><dd>{{ proposal.companyName }} · {{ proposal.roleName }}</dd></div>
      <div v-if="proposal.previousJd && proposal.previousJd.id !== proposal.jd?.id">
        <dt>{{ $t('岗位') }}</dt><dd>{{ jobName(proposal.previousJd) }} → {{ jobName(proposal.jd) }}</dd>
      </div>
      <div>
        <dt>{{ $t('投递简历') }}</dt>
        <dd>{{ proposal.kind === 'relation_correction' && proposal.previousResume?.id !== proposal.resume?.id
          ? `${resumeName(proposal.previousResume)} → ${resumeName(proposal.resume)}` : resumeName(proposal.resume) }}</dd>
      </div>
    </dl>
    <p v-if="proposal.duplicate" class="application-duplicate-warning">
      {{ $tf('已有 {count} 条投递记录，最近一条：{status}。', {
        count: proposal.duplicate.count,
        status: `${STATUS_LABELS[proposal.duplicate.latestStatus]} · ${proposal.duplicate.latestAppliedAt
          ? dayTime(proposal.duplicate.latestAppliedAt)
          : $t('时间待确认')}`,
      }) }}
    </p>
  </div>
</template>
