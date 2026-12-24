<script setup lang="ts">
import { computed } from "vue";

import type { ApplicationRecord, SubmissionReceiptView } from "@desktop/types";
import { localeCode, translate } from "../i18n/locale";
import { resumeHostLabel } from "../resume-workspace/resume-host-label";
import { deliveryLabel } from "../tracker/application-labels";

const props = defineProps<{
  application: ApplicationRecord;
  submissionReceipt: SubmissionReceiptView | undefined;
}>();

/** Only what is known: an empty field tells nothing and takes the place of one that does. */
const rows = computed(() => {
  const { application, submissionReceipt: receipt } = props;
  const resume = application.resumeTitleSnapshot && resumeHostLabel(application.resumeTitleSnapshot);
  return [
    { label: "投递时间", value: application.appliedAt && time(application.appliedAt) },
    { label: "投递方式", value: application.deliveryMethod === "manual" ? null : deliveryLabel(application.deliveryMethod) },
    { label: "岗位", value: application.jdTitleSnapshot === application.roleName ? null : application.jdTitleSnapshot },
    { label: "投递简历", value: resume
      ? `${resume}${application.resumeFileId ? ` · ${translate("原始文件")}` : ""}` : translate("没有用到简历") },
    { label: "联系人", value: application.contact },
    { label: "内推码", value: application.referralCode },
    { label: "提交情况", value: receipt &&
      `${translate(receipt.status === "confirmed" ? "已确认提交" : "由你确认已提交")} · ${time(receipt.createdAt)}` },
    { label: "公司业务", value: application.companyBusiness },
    { label: "岗位摘要", value: application.roleSummary },
    { label: "公司文化", value: application.companyCulture },
    { label: "拒绝原因", value: application.rejectionReason },
  ].filter((row) => row.value);
});
function time(value: string): string {
  return new Date(value).toLocaleString(localeCode());
}
</script>

<template>
  <dl class="tracker-detail-list">
    <div v-for="row in rows" :key="row.label"><dt>{{ $t(row.label) }}</dt><dd>{{ row.value }}</dd></div>
  </dl>
</template>
