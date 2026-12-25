<script setup lang="ts">
import { ArrowRight, ExternalLink, KeyRound } from "@lucide/vue";
import { computed, ref } from "vue";

import type { DesktopApi } from "@desktop/types";
import DialogSelect from "../components/DialogSelect.vue";
import { appLocale, setLocale, translate } from "../i18n/locale";
import { CUSTOM_PROVIDER, presetById, RECOMMENDED_PROVIDER, serviceOptions } from "../settings/ai-provider-presets";
import ConnectAnswer from "../settings/ConnectAnswer.vue";
import LocalModels from "../settings/LocalModels.vue";
import ModelConcern from "../settings/ModelConcern.vue";
import ModelPicker from "../settings/ModelPicker.vue";
import ProviderKeyField from "../settings/ProviderKeyField.vue";
import { tidyKey } from "../settings/provider-key";
import { useAiProviderForm, type ConnectedModel } from "../settings/use-ai-provider-form";
import { useConnectShortcuts } from "../settings/use-connect-shortcuts";

/** The first page of the app: one key, and the first message can be sent. */
const props = defineProps<{ api: DesktopApi; busy: boolean; error?: string | undefined }>();
const emit = defineEmits<{ connected: []; tour: []; restore: []; later: [] }>();
const form = useAiProviderForm(props.api.aiProvider, true);
const { apiKey, askModel, baseUrl, candidates, connected, keyless, listing, modelId, models, recognised, service, step, suggested } = form;

const shortcuts = useConnectShortcuts(props.api.aiProvider, form);
/** Each language is called what its speakers call it, so it is found in either one. */
const languages = [{ locale: "zh-CN", name: "中文" }, { locale: "en-US", name: "English" }] as const;
const byHand = ref(false);
const services = computed(() => [
  ...serviceOptions().map(({ id, label }) => ({ value: id, label: translate(label) })),
  { value: CUSTOM_PROVIDER, label: translate("其他服务（自己填写地址）") },
]);
/** The question is asked when the key does not answer it, or when the user wants to. */
const showServices = computed(() => byHand.value || (tidyKey(apiKey.value).length >= 16 && !recognised.value && !candidates.value.length));
/** Stays while the address is typed, also when its first letters are those of a known service. */
const ownAddress = ref(false);
const waiting = computed(() => Boolean(step.value) || props.busy);

function choose(id: string): void {
  ownAddress.value = id === CUSTOM_PROVIDER;
  form.choose(id);
}
function ownService(): void {
  byHand.value = true;
  choose(CUSTOM_PROVIDER);
}
function paste(event: ClipboardEvent): void {
  if (!shortcuts.paste(event) || service.value !== CUSTOM_PROVIDER) return;
  byHand.value = true;
  ownAddress.value = true;
}
function submit(): Promise<void> {
  // A short key of a relay says nothing by itself, so the question it needs has to be on the page.
  if (apiKey.value.trim() && !service.value && !candidates.value.length) byHand.value = true;
  return connect(form.connect());
}
async function connect(work: Promise<ConnectedModel | undefined>): Promise<void> {
  const result = await work;
  // What did not go as planned is worth reading before the page goes away.
  if (result && !result.warning && !result.untested) emit("connected");
}
</script>

<template>
  <section class="first-run app-scrollbar" aria-labelledby="first-run-title">
    <form class="first-run-card ai-provider-form" @submit.prevent="submit">
      <div class="tracker-view-switcher first-run-language" role="group" :aria-label="$t('语言')">
        <button
          v-for="language in languages"
          :key="language.locale"
          type="button"
          :lang="language.locale"
          :class="{ active: appLocale === language.locale }"
          :aria-pressed="appLocale === language.locale"
          @click="setLocale(language.locale)"
        >{{ language.name }}</button>
      </div>
      <span class="first-run-symbol" aria-hidden="true"><KeyRound :size="22" :stroke-width="1.6" /></span>
      <h1 id="first-run-title">{{ $t('粘贴你的 API Key') }}</h1>
      <p class="first-run-lead">{{ $t('连上模型就能开始聊天、写简历、投递。Key 加密保存在这台电脑，只发给你选的模型服务。') }}</p>

      <ProviderKeyField autofocus :form="form" :placeholder="keyless ? $t('本机服务一般不需要，可留空') : $t('Key，或含地址和模型的整段配置')"
        @pasted="paste"
        @settled="shortcuts.readList"
      />
      <label v-if="showServices">
        <span>{{ byHand ? $t('模型服务') : $t('这个 Key 是哪家的？') }}</span>
        <DialogSelect
          :model-value="service"
          :options="services"
          :aria-label="$t('模型服务')"
          :placeholder="$t('选择模型服务')"
          @update:model-value="choose"
        />
      </label>
      <label v-if="ownAddress">
        <span>{{ $t('接口地址') }}</span>
        <input
          v-model="baseUrl"
          type="text"
          inputmode="url"
          name="llm-base-url"
          autocomplete="off"
          spellcheck="false"
          :placeholder="$t('例如 https://api.deepseek.com')"
          @paste="paste"
          @change="shortcuts.readList"
        >
      </label>
      <label v-if="askModel">
        <span>{{ $t('模型') }}</span>
        <ModelPicker
          v-model="modelId"
          :models="models"
          :suggested="suggested"
          :loading="listing"
          :disabled="waiting"
          :placeholder="$t('选择或填写模型名')"
        />
      </label>
      <ModelConcern v-if="askModel" :base-url="baseUrl" :model="modelId" />

      <button v-if="connected" class="primary-button first-run-connect" type="button" :disabled="busy" @click="emit('connected')">
        {{ $t('开始使用') }}<ArrowRight :size="15" aria-hidden="true" />
      </button>
      <button v-else class="primary-button first-run-connect" type="submit" :disabled="waiting">
        {{ step ? $t('正在连接…') : askModel ? $t('测试并保存') : $t('连接') }}
      </button>
      <ConnectAnswer :form="form" @save-anyway="connect(form.saveAnyway())" />

      <p class="ai-provider-note">
        <span>
          {{ $t('没有 Key？') }}
          <button class="privacy-link-button" type="button" @click="api.shell.openExternal(RECOMMENDED_PROVIDER.keyPage!)">
            {{ $t('去 DeepSeek 创建') }}<ExternalLink :size="12" aria-hidden="true" />
          </button>
          {{ $t('推荐它：国内可直接注册，按用量付费，价格低，支持 Coolto 需要的工具调用。') }}
        </span>
      </p>
      <p v-if="!showServices" class="ai-provider-note">
        <span>
          <button class="privacy-link-button" type="button" @click="byHand = true">{{ $t('选择模型服务商') }}</button>
          ·
          <button class="privacy-link-button" type="button" @click="ownService">{{ $t('自己填接口地址') }}</button>
        </span>
      </p>
      <p v-else-if="presetById(service)?.keyPage && service !== RECOMMENDED_PROVIDER.id" class="ai-provider-note">
        <button class="privacy-link-button" type="button" @click="api.shell.openExternal(presetById(service)!.keyPage!)">
          {{ $t('去这家服务商创建 Key') }}<ExternalLink :size="12" aria-hidden="true" />
        </button>
      </p>
    </form>

    <LocalModels class="first-run-local" :api="api.aiProvider" :disabled="waiting || Boolean(connected)" @use="(server, model) => connect(shortcuts.useLocal(server, model))" />

    <div class="first-run-other">
      <button class="secondary-button" type="button" :disabled="waiting" @click="emit('tour')">{{ $t('先看示例') }}</button>
      <button class="secondary-button" type="button" :disabled="waiting" @click="emit('restore')">{{ $t('从另一台电脑恢复') }}</button>
      <button class="secondary-button" type="button" :disabled="waiting" @click="emit('later')">{{ $t('先不连接，进去看看') }}</button>
    </div>
    <p class="first-run-hint">{{ $t('不连接也能存简历原件、存岗位、记录投递、逛招聘网站。') }}</p>
    <p v-if="error" class="ai-provider-note is-failed" role="alert">{{ error }}</p>
  </section>
</template>
