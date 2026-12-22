<script setup lang="ts">
import { CircleAlert, CircleCheck, TriangleAlert } from "@lucide/vue";
import { computed, useTemplateRef, watch } from "vue";

import type { DesktopApi } from "@desktop/types";
import DialogSelect from "./DialogSelect.vue";
import { translate, translateLines } from "../i18n/locale";
import { AI_PROVIDER_PRESETS, CUSTOM_PROVIDER } from "../settings/ai-provider-presets";
import { useAiProviderForm } from "../settings/use-ai-provider-form";

const props = defineProps<{ api: DesktopApi }>();
const {
  apiKey, baseUrl, busy, choose, contextWindow, error, insecure, justSaved, keepsSavedKey, local,
  modelId, preset, result, save, smallWindow, test,
} = useAiProviderForm(props.api.aiProvider);

const services = computed(() => [
  ...AI_PROVIDER_PRESETS.map(({ id, label }) => ({ value: id, label })),
  { value: CUSTOM_PROVIDER, label: translate("其他服务（自己填写地址）") },
]);
const modelHint = computed(() => translate(preset.value === "deepseek" ? "例如 deepseek-flash"
  : local.value ? "本机已下载的模型名" : "按服务商文档里的写法填写"));
const keyPage = computed(() => AI_PROVIDER_PRESETS.find(({ id }) => id === preset.value)?.keyPage);
const keyHint = computed(() => translate(keepsSavedKey.value ? "已保存，留空则保持不变"
  : local.value ? "本机服务一般不需要，可留空" : "不会显示在界面里"));

// The buttons are the last thing in a scrolling page, so what they answer may be below its edge.
const answer = useTemplateRef<HTMLElement>("answer");
watch([result, justSaved, error], () => answer.value?.scrollIntoView?.({ block: "nearest" }), { flush: "post" });
</script>

<template>
  <form class="ai-provider-form" @submit.prevent="save">
    <label>
      <span>{{ $t('模型服务') }}</span>
      <DialogSelect
        :model-value="preset"
        :options="services"
        :aria-label="$t('模型服务')"
        data-settings-initial-focus
        @update:model-value="choose"
      />
    </label>
    <label>
      <span>{{ $t('接口地址') }}</span>
      <input
        v-model="baseUrl"
        type="url"
        name="llm-base-url"
        autocomplete="off"
        spellcheck="false"
        :aria-describedby="insecure ? 'ai-provider-insecure' : undefined"
        :placeholder="$t('例如 https://api.deepseek.com')"
      >
    </label>
    <p v-if="insecure" id="ai-provider-insecure" class="ai-provider-note attention" role="alert">
      <TriangleAlert :size="15" aria-hidden="true" />
      <span>{{ $t('这个地址没有加密。API Key 和对话内容会以明文经过网络，途中的人可以看到。请改用 https:// 开头的地址。') }}</span>
    </p>
    <label>
      <span>{{ $t('模型名') }}</span>
      <input
        v-model="modelId"
        type="text"
        name="llm-model"
        autocomplete="off"
        spellcheck="false"
        :placeholder="modelHint"
      >
    </label>
    <label>
      <span>{{ $t('API Key') }}</span>
      <input
        v-model="apiKey"
        type="password"
        name="llm-api-key"
        autocomplete="off"
        :aria-describedby="local ? undefined : 'ai-provider-key-help'"
        :placeholder="keyHint"
      >
    </label>
    <p v-if="!local" id="ai-provider-key-help" class="ai-provider-note">
      <span>
        {{ $t('API Key 是模型服务商发给你的一串密码，Coolto 凭它使用模型。在服务商网站注册后就能创建，用多少由服务商向你收费。') }}
        <button v-if="keyPage" class="privacy-link-button" type="button" @click="api.shell.openExternal(keyPage)">
          {{ $t('去服务商网站创建') }}
        </button>
      </span>
    </p>
    <label>
      <span>{{ $t('上下文长度（可选）') }}</span>
      <input
        v-model="contextWindow"
        type="text"
        name="llm-context-window"
        inputmode="numeric"
        autocomplete="off"
        spellcheck="false"
        aria-describedby="ai-provider-window"
        :placeholder="$t('例如 128000 或 128k')"
      >
    </label>
    <p id="ai-provider-window" class="ai-provider-note" :class="{ attention: smallWindow }">
      <TriangleAlert v-if="smallWindow" :size="15" aria-hidden="true" />
      <span>{{ local
        ? $t('Ollama、LM Studio 默认只给模型很短的上下文，放不下 Coolto 的说明和工具。请先在那边调到 64K 以上，再在这里填同样的数。')
        : $t('一般留空即可。模型一次能处理多少 token，低于 64K 时长对话和生成简历容易中断。') }}</span>
    </p>
    <p class="settings-pane-lead">
      {{ $t('兼容 OpenAI Chat Completions。Key 只保存在本机系统凭据库，界面读不到明文。') }}
    </p>
    <div class="ai-provider-actions">
      <button class="secondary-button" type="submit" :disabled="Boolean(busy)">
        {{ busy === 'save' ? $t('正在保存…') : $t('保存 AI 接口') }}
      </button>
      <button class="secondary-button" type="button" :disabled="Boolean(busy)" @click="test">
        {{ busy === 'test' ? $t('正在测试…') : $t('测试连接') }}
      </button>
    </div>
    <div ref="answer" class="ai-provider-answer">
      <div role="status">
        <p v-if="justSaved" class="ai-provider-note">
          <CircleCheck :size="15" aria-hidden="true" />
          <span>{{ $t('已保存，下次对话会使用新配置。') }}</span>
        </p>
        <p v-if="result" class="ai-provider-note" :class="`is-${result.status}`" data-testid="ai-provider-test-result">
          <CircleCheck v-if="result.status === 'ok'" :size="15" aria-hidden="true" />
          <TriangleAlert v-else-if="result.status === 'limited'" :size="15" aria-hidden="true" />
          <CircleAlert v-else :size="15" aria-hidden="true" />
          <span>{{ translateLines(result.message) }}</span>
        </p>
      </div>
      <p v-if="error" class="form-error" role="alert">{{ error }}</p>
    </div>
  </form>
</template>
