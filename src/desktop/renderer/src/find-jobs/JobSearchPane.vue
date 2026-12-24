<script setup lang="ts">
/** Searches open jobs and opens the searches of job sites. Saving and applying need no model. */
defineEmits<{
  /** Jobs were saved; the list of saved jobs shows them. */
  saved: [jdIds: string[]];
  openJob: [jdId: string];
  apply: [jdId: string];
  /** Opens the dialog that adds a job from a link or from pasted text. */
  addJob: [];
}>();
</script>

<template>
  <section class="job-search-pane" data-testid="job-search-pane" />
</template>
