<script setup lang="ts">
import type { ApplicationCreateInput } from "@desktop/types";

/** Everything one application needs in one place: resume, message, common answers, where to apply, and the record. */
defineProps<{ jdId: string }>();
defineEmits<{
  close: [];
  /** The application is recorded; the shell shows it. */
  recorded: [applicationId: string];
  /** Opens the full record form, filled in as far as it is known. */
  record: [initial: Partial<ApplicationCreateInput>];
  /** Starts a chat about this job, for example to write a resume for it. */
  startChat: [action: "generate" | "match", jdId: string, title: string, company?: string | null];
}>();
</script>

<template>
  <section class="apply-job-panel" data-testid="apply-job-panel" />
</template>
