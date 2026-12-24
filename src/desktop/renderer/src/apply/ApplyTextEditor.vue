<script setup lang="ts">
import { Copy, RotateCcw, Sparkles, Square, Undo2 } from "@lucide/vue";
import { computed, onBeforeUnmount, onMounted, ref } from "vue";

import type { ApplyWay } from "@desktop/types";
import { isLoopbackAddress } from "../../../../agent/provider-address.js";
import WritingError from "../components/WritingError.vue";
import { desktopApi } from "../lib/desktop-api";
import { onSettingsClosed, openSettings } from "../settings/open-settings";
import { TEXT_LABELS } from "./apply-ways";
import type { ApplyText } from "./use-apply-text";

const props = defineProps<{ way: ApplyWay; text: ApplyText }>();
defineEmits<{ copy: [text: string] }>();

/** Greetings on the job platforms are cut or not read beyond this. */
const CHAT_LENGTH = 100;
const { canUndo, edit, error, missing, own, stop, text: value, undo, usePlain, write, writing } = props.text;
const wish = ref("");
const aiReady = ref(true);

const tooLong = computed(() => props.way === "chat" && /\p{Script=Han}/u.test(value.value.body) &&
  Array.from(value.value.body).length > CHAT_LENGTH);
const sources = computed(() => value.value.sources.map(({ title }) => title).join("、"));

async function checkAi(): Promise<void> {
  // Unknown is not "missing": the request itself then says what is wrong.
  const provider = await desktopApi.aiProvider.get().catch(() => undefined);
  aiReady.value = !provider || provider.hasApiKey || isLoopbackAddress(provider.baseUrl);
}
let unsubscribe: (() => void) | undefined;
onMounted(() => { unsubscribe = onSettingsClosed(() => void checkAi()); void checkAi(); });
onBeforeUnmount(() => unsubscribe?.());

async function ask(): Promise<void> {
  await write(wish.value);
  if (!error.value) wish.value = "";
}
</script>

<template>
  <section class="apply-section apply-text" aria-labelledby="apply-text-title">
    <div class="apply-heading">
      <h3 id="apply-text-title">{{ $t(TEXT_LABELS[way]) }}<small v-if="way === 'web'">{{ $t('表里有这一栏时再用') }}</small></h3>
      <button class="small-secondary-button icon-label" type="button" :disabled="!value.body.trim()" @click="$emit('copy', value.body)">
        <Copy :size="14" aria-hidden="true" />{{ $t('复制') }}
      </button>
    </div>
    <textarea
      :value="value.body" :rows="way === 'chat' ? 4 : 9" maxlength="10000" aria-labelledby="apply-text-title"
      :readonly="Boolean(writing)" @input="edit({ body: ($event.target as HTMLTextAreaElement).value })"
    />
    <p v-if="tooLong" class="apply-note">{{ $tf('打招呼的话最好在 100 字以内，现在有 {count} 字。', { count: Array.from(value.body).length }) }}</p>
    <p v-if="missing.length" class="apply-warning" role="status">{{ $tf('还有要补上的内容：{parts}', { parts: missing.join('、') }) }}</p>
    <p v-if="value.doubts.length" class="apply-warning" role="status">
      {{ $tf('这些内容在你的资料里没找到，发送前请核对：{items}', { items: value.doubts.join('、') }) }}
    </p>
    <p v-if="sources" class="apply-note">{{ $tf('根据这些经历写的：{items}', { items: sources }) }}</p>
    <form v-if="aiReady" class="apply-row" @submit.prevent="ask">
      <input v-model="wish" class="apply-wish" maxlength="300" :disabled="Boolean(writing)" :aria-label="$t('想怎么写')" :placeholder="$t('想怎么写？可以不填')">
      <button v-if="writing" class="secondary-button icon-label" type="button" @click="stop">
        <Square :size="13" aria-hidden="true" />{{ $t('停止') }}
      </button>
      <button v-else class="secondary-button icon-label" type="submit">
        <Sparkles :size="14" aria-hidden="true" />{{ $t(wish.trim() ? '按要求改写' : '帮我写') }}
      </button>
    </form>
    <p v-else class="apply-note">
      {{ $t('填好 AI 接口后，可以按你的经历帮你写。') }}
      <button class="repository-link-action" type="button" @click="openSettings('ai')">{{ $t('去设置') }}</button>
    </p>
    <p v-if="writing" class="apply-note" role="status">{{ $t('正在根据你的经历和岗位描述写…') }}</p>
    <WritingError v-if="error" :message="error" @retry="ask" />
    <div v-if="!writing && (canUndo || own)" class="apply-row">
      <button v-if="canUndo" class="small-secondary-button icon-label" type="button" @click="undo">
        <Undo2 :size="14" aria-hidden="true" />{{ $t('恢复上一版') }}
      </button>
      <button v-if="own" class="small-secondary-button icon-label" type="button" @click="usePlain">
        <RotateCcw :size="14" aria-hidden="true" />{{ $t('用回默认文字') }}
      </button>
    </div>
  </section>
</template>
