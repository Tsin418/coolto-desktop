<script setup lang="ts">
/**
 * What the user should do today. Reads the data on this computer only; needs no model.
 * The shell answers the events; this page never changes the page itself.
 */
defineEmits<{
  toggleSidebar: [];
  /** Opens the application, at one of its interviews when there is one. */
  openApplication: [applicationId: string, interviewId?: string];
  /** Opens the panel that gets one saved job applied for. */
  apply: [jdId: string];
  findJobs: [];
  myJobs: [];
  importResume: [];
  connectModel: [];
  openChat: [];
  /** Opens a chat that prepares this interview. */
  prepareInterview: [applicationId: string, interviewId: string];
  /** Opens a chat that writes one follow-up for this application. */
  writeFollowUp: [applicationId: string];
  /** Opens the dialog that takes a pasted mail, SMS or chat message. */
  pasteNotice: [];
}>();
</script>

<template>
  <section class="today-view" data-testid="today-view" />
</template>
