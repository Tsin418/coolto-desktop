<script setup lang="ts">
import { Cpu, LoaderCircle } from "@lucide/vue";
import { nextTick, ref, useTemplateRef } from "vue";

import type { AiProviderDesktopApi } from "@desktop/types";
import { translate } from "../i18n/locale";
import { announce } from "../lib/announce";

/** Looks for model servers on this computer when asked, and connects one with a click. */
const props = defineProps<{ api: AiProviderDesktopApi; disabled?: boolean }>();
const emit = defineEmits<{ use: [baseUrl: string, model: string] }>();

const SHOWN = 8;
const looking = ref(false);
const found = ref<Awaited<ReturnType<AiProviderDesktopApi["localServers"]>>>();
const all = ref(false);
const button = useTemplateRef<HTMLButtonElement>("button");

async function look(): Promise<void> {
  looking.value = true;
  announce(translate("正在检测本机模型…"));
  found.value = await props.api.localServers().catch(() => []);
  looking.value = false;
  await nextTick();
  // The button was disabled while looking, which lets go of the focus.
  if (document.activeElement === document.body) button.value?.focus();
}
</script>

<template>
  <div class="local-models">
    <button ref="button" class="secondary-button" type="button" :disabled="disabled || looking" @click="look">
      <LoaderCircle v-if="looking" class="spin" :size="15" aria-hidden="true" />
      <Cpu v-else :size="15" aria-hidden="true" />
      {{ looking ? $t('正在检测本机模型…') : $t('检测本机模型') }}
    </button>
    <div role="status">
      <p v-if="found && !found.length" class="ai-provider-note">
        <span>{{ $t('没找到正在运行的本机模型。先启动 Ollama，或在 LM Studio 的 Developer 页打开本地接口（Start Server），再检测一次。') }}</span>
      </p>
      <section v-for="server in found" :key="server.baseUrl" class="local-server" :aria-label="server.name">
        <strong>{{ server.name }}</strong>
        <p v-if="!server.models.length" class="ai-provider-note">
          <span>{{ $t('它在运行，但还没有可以聊天的模型。先下载或加载一个，再检测一次。') }}</span>
        </p>
        <div v-else class="local-model-list">
          <button
            v-for="model in all ? server.models : server.models.slice(0, SHOWN)"
            :key="model"
            class="provider-choice"
            type="button"
            :disabled="disabled"
            :title="$tf('连接 {model}', { model })"
            @click="emit('use', server.baseUrl, model)"
          >
            {{ model }}
          </button>
          <button v-if="!all && server.models.length > SHOWN" class="privacy-link-button" type="button" @click="all = true">
            {{ $tf('全部 {count} 个', { count: server.models.length }) }}
          </button>
        </div>
      </section>
      <p v-if="found?.some((server) => server.models.length)" class="ai-provider-note">
        <span>{{ $t('点一个模型就连好，不用 Key。本机模型默认的上下文很短，请在它的设置里调到 64K 以上。') }}</span>
      </p>
    </div>
  </div>
</template>
