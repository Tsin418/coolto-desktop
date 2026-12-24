<script setup lang="ts">
defineProps<{ title: string; count: number; anchor?: string }>();
</script>

<template>
  <section class="today-section" :aria-label="title">
    <header>
      <h2 :id="anchor" tabindex="-1">{{ title }}<span>{{ count }}</span></h2>
      <slot name="action" />
    </header>
    <slot name="top" />
    <ul><slot /></ul>
    <slot name="more" />
  </section>
</template>
