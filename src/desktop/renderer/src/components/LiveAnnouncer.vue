<script setup lang="ts">
import { announcement } from "../lib/announce";
</script>

<template>
  <p class="sr-only" role="status" aria-live="polite" aria-atomic="true">{{ announcement }}</p>
</template>
