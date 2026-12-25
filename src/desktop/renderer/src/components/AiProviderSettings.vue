<script setup lang="ts">
import { TriangleAlert } from "@lucide/vue";
import { computed, onBeforeUnmount, ref } from "vue";

import type { DesktopApi } from "@desktop/types";
import DialogSelect from "./DialogSelect.vue";
import { translate } from "../i18n/locale";
import { CUSTOM_PROVIDER, presetById, serviceOptions } from "../settings/ai-provider-presets";
import ConnectAnswer from "../settings/ConnectAnswer.vue";
import LocalModels from "../settings/LocalModels.vue";
import ModelConcern from "../settings/ModelConcern.vue";
import ModelPicker from "../settings/ModelPicker.vue";
import { hasContinuation, settingsChanged, takeContinuation } from "../settings/open-settings";
import ProviderKeyField from "../settings/ProviderKeyField.vue";
import SavedProviders from "../settings/SavedProviders.vue";
import { useAiProviderForm, type ConnectedModel } from "../settings/use-ai-provider-form";
import { useConnectShortcuts } from "../settings/use-connect-shortcuts";

const props = defineProps<{ api: DesktopApi }>();
/** The user came here to get past something, and that works now. */
const emit = defineEmits<{ done: [] }>();
const form = useAiProviderForm(props.api.aiProvider);
const shortcuts = useConnectShortcuts(props.api.aiProvider, form);
const {
  baseUrl, contextWindow, insecure, keepsSavedKey, keyless, listing, local, modelId, models, service, smallWindow, step, suggested,
} = form;

const services = computed(() => [
  ...serviceOptions().map(({ id, label }) => ({ value: id, label: translate(label) })),
  { value: CUSTOM_PROVIDER, label: translate("其他服务（自己填写地址）") },
]);
const preset = computed(() => presetById(service.value));
const keyHint = computed(() => translate(keepsSavedKey.value ? "已保存，留空则保持不变"
  : keyless.value ? "本机服务一般不需要，可留空" : "粘贴你的 API Key"));
/** Addresses and window sizes are for people with a server of their own. */
const ownServer = computed(() => service.value === CUSTOM_PROVIDER || local.value);
const advancedOpen = ref(false);

/** Something waits for the model, and there is a warning to read first. */
const paused = ref(false);
let gone = false;
onBeforeUnmount(() => { gone = true; });

async function finish(work: Promise<ConnectedModel | undefined>): Promise<void> {
  paused.value = false;
  const result = await work;
  if (!result) return;
  // The settings were closed while it was connecting: the pages behind them still show "not connected".
  if (gone) settingsChanged();
  else if (result.warning || result.untested) paused.value = hasContinuation();
  else goOn();
}
function goOn(): void {
  const next = takeContinuation();
  if (!next) return;
  emit("done");
  next();
}
</script>

<template>
  <form class="ai-provider-form" @submit.prevent="finish(form.connect())">
    <SavedProviders :form="form" @use="finish(form.use($event))" />
    <LocalModels :api="api.aiProvider" :disabled="Boolean(step)" @use="(server, model) => finish(shortcuts.useLocal(server, model))" />
    <label>
      <span>{{ $t('模型服务') }}</span>
      <DialogSelect
        :model-value="service"
        :options="services"
        :aria-label="$t('模型服务')"
        :placeholder="$t('选择模型服务')"
        @update:model-value="form.choose"
      />
    </label>
    <p v-if="preset?.note" class="ai-provider-note">{{ $t(preset.note) }}</p>
    <ProviderKeyField :form="form" :placeholder="keyHint" :described-by="keyless ? undefined : 'ai-provider-key-help'"
      @pasted="shortcuts.paste"
      @settled="shortcuts.readList" />
    <p v-if="!keyless" id="ai-provider-key-help" class="ai-provider-note">
      <span>
        {{ $t('API Key 是模型服务商发给你的一串密码，Coolto 凭它使用模型。在服务商网站注册后就能创建，用多少由服务商向你收费。') }}
        <button v-if="preset?.keyPage" class="privacy-link-button" type="button" @click="api.shell.openExternal(preset.keyPage)">
          {{ $t('去服务商网站创建') }}
        </button>
      </span>
    </p>
    <label>
      <span>{{ $t('模型') }}</span>
      <ModelPicker
        v-model="modelId"
        :models="models"
        :suggested="suggested"
        :loading="listing"
        :disabled="Boolean(step)"
        :placeholder="$t('留空会自动选一个合适的')"
        @open="form.loadModels"
      />
    </label>
    <ModelConcern :base-url="baseUrl" :model="modelId" />
    <details class="ai-provider-advanced" :open="ownServer || insecure || advancedOpen" @toggle="advancedOpen = ($event.target as HTMLDetailsElement).open">
      <summary>{{ $t('高级') }}</summary>
      <label>
        <span>{{ $t('接口地址') }}</span>
        <input
          v-model="baseUrl"
          type="text"
          inputmode="url"
          name="llm-base-url"
          autocomplete="off"
          spellcheck="false"
          :aria-describedby="insecure ? 'ai-provider-insecure' : undefined"
          :placeholder="$t('例如 https://api.deepseek.com')"
          @paste="shortcuts.paste"
          @change="shortcuts.readList"
        >
      </label>
      <p v-if="insecure" id="ai-provider-insecure" class="ai-provider-note attention" role="alert">
        <TriangleAlert :size="15" aria-hidden="true" />
        <span>{{ $t('这个地址没有加密。API Key 和对话内容会以明文经过网络，途中的人可以看到。请改用 https:// 开头的地址。') }}</span>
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
      <p class="ai-provider-note">
        {{ $t('兼容 OpenAI Chat Completions。Key 加密保存在这台电脑，密钥由操作系统保护，界面读不到明文。') }}
      </p>
    </details>
    <div class="ai-provider-actions">
      <button class="primary-button" type="submit" :disabled="Boolean(step)">{{ step ? $t('正在连接…') : $t('连接') }}</button>
    </div>
    <ConnectAnswer :form="form" :waiting="paused" @save-anyway="finish(form.saveAnyway())" @go-on="goOn" />
  </form>
</template>
