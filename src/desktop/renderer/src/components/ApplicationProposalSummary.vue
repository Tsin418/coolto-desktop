<script setup lang="ts">
import type { ApplicationWriteProposal } from "@desktop/types";
import { translate } from "../i18n/locale";
import { jobOptionLabel } from "../job-assets/job-repository-labels";
import { STATUS_LABELS } from "../tracker/application-labels";

defineProps<{ proposal: ApplicationWriteProposal }>();

function resumeName(resume: ApplicationWriteProposal["resume"]): string {
  return resume.file ? `${resume.title} · ${translate("原始文件")}` : resume.title;
}

/** "old → new", or just the name when the correction leaves it alone. */
function change(before: string, after: string, same: boolean): string {
  return same ? after : `${before} → ${after}`;
}
</script>

<template>
  <div class="application-proposal-summary">
    <p v-if="proposal.kind === 'relation_correction'" class="application-proposal-notice">
      {{ $t('将直接纠正原投递记录，不会复制或取消记录。') }}
    </p>
    <dl>
      <div><dt>{{ $t('公司 / 岗位') }}</dt><dd>{{ proposal.companyName }} · {{ proposal.roleName }}</dd></div>
      <div v-if="proposal.previousJd">
        <dt>{{ $t('JD 关联') }}</dt><dd>{{ change(jobOptionLabel(proposal.previousJd), jobOptionLabel(proposal.jd), proposal.previousJd.id === proposal.jd.id) }}</dd>
      </div>
      <div v-else><dt>{{ $t('投递 JD') }}</dt><dd>{{ jobOptionLabel(proposal.jd) }}</dd></div>
      <div v-if="proposal.previousResume">
        <dt>{{ $t('关联简历') }}</dt><dd>{{ change(resumeName(proposal.previousResume), resumeName(proposal.resume), proposal.previousResume.id === proposal.resume.id) }}</dd>
      </div>
      <div v-else><dt>{{ $t('实际投递的简历') }}</dt><dd>{{ resumeName(proposal.resume) }}</dd></div>
      <div>
        <dt>{{ $t('内容指纹') }}</dt>
        <dd><code>{{ proposal.resumeContentHashSnapshot.slice(0, 12) }}…</code></dd>
      </div>
    </dl>
    <p v-if="proposal.duplicate" class="application-duplicate-warning">
      {{ $tf('同一岗位和简历已有 {count} 次投递；最近状态为 {status}。仍可继续记录。', {
        count: proposal.duplicate.count,
        status: `${STATUS_LABELS[proposal.duplicate.latestStatus]} · ${proposal.duplicate.latestAppliedAt
          ? new Date(proposal.duplicate.latestAppliedAt).toLocaleString($locale())
          : $t('时间待确认')}`,
      }) }}
    </p>
    <p class="application-proposal-footnote">
      {{ $t('确认后保存到这台电脑，并保留本次确认时的简历内容指纹。') }}
    </p>
  </div>
</template>
