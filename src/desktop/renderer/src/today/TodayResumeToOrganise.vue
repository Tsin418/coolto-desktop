<script setup lang="ts">
/**
 * The resume is kept as a file but no experience was made from it: the card that would have done it was
 * not answered, or is gone after a restart. Offered until the user says no.
 */
import { ref } from "vue";

const emit = defineEmits<{ again: []; chat: [] }>();
const KEY = "coolto-resume-organise-off";
const off = ref(localStorage.getItem(KEY) === "1");

function dismiss(): void {
  off.value = true;
  localStorage.setItem(KEY, "1");
}
</script>

<template>
  <section v-if="!off" class="today-organise" data-testid="today-organise">
    <p>{{ $t('简历原件已经存好，可以直接投递，但还没有整理成经历。对话里有没确认的整理卡就去确认，没有可以重新整理。') }}</p>
    <div>
      <button type="button" class="small-secondary-button" @click="emit('again')">{{ $t('重新整理') }}</button>
      <button type="button" class="small-secondary-button" @click="emit('chat')">{{ $t('去对话里看') }}</button>
      <button type="button" class="loop-inline-action" @click="dismiss">{{ $t('不用整理') }}</button>
    </div>
  </section>
</template>
