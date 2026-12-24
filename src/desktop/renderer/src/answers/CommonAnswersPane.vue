<script setup lang="ts">
/** The answers the user gives on every application form: read, write, copy, delete. No model needed. */
import { Plus, Search } from "@lucide/vue";
import { nextTick, onMounted, ref } from "vue";

import type { CommonAnswer } from "@desktop/types";
import { translate } from "../i18n/locale";
import { desktopApi } from "../lib/desktop-api";
import type { AnswerSuggestion } from "./answer-suggestions";
import CommonAnswerCard from "./CommonAnswerCard.vue";
import CommonAnswerEditor from "./CommonAnswerEditor.vue";
import { useCommonAnswers } from "./use-common-answers";

const {
  items, loaded, busy, error, search, editing, session, changed, removed, canAskModel, shown, groups, suggestions,
  load, write, start, cancel, save, remove, undoRemove,
} = useCommonAnswers(desktopApi);
const root = ref<HTMLElement>();
onMounted(load);

const isEdited = (id: string): boolean => Boolean(editing.value?.id && editing.value.id === id);

/** Shows the form, also when it stays because something in it is not saved yet. */
async function edit(item?: CommonAnswer): Promise<void> {
  if (!write(item)) await showOpenForm();
}
async function showOpenForm(): Promise<void> {
  await nextTick();
  root.value?.querySelector<HTMLElement>("textarea[name=answer]")?.focus();
}

async function close(id?: string): Promise<void> {
  cancel();
  await nextTick();
  const card = id ? root.value?.querySelector<HTMLElement>(`[data-answer-id="${id}"] .icon-button`) : undefined;
  (card ?? root.value?.querySelector<HTMLElement>(".answers-new"))?.focus();
}

async function saveAndClose(draft: Parameters<typeof save>[0]): Promise<void> {
  if (await save(draft)) await close(draft.id);
}

async function begin(suggestion: AnswerSuggestion): Promise<void> {
  if (await start(suggestion, translate(suggestion.question))) root.value?.scrollTo({ top: 0 });
  else await showOpenForm();
}
</script>

<template>
  <section ref="root" class="common-answers-pane" data-testid="common-answers-pane" :aria-label="$t('常用回答')">
    <div class="answers-page">
      <div class="answers-toolbar">
        <label v-if="items.length" class="experience-search answers-search">
          <Search :size="15" aria-hidden="true" />
          <input v-model="search" type="search" :placeholder="$t('搜索问题或回答')" :aria-label="$t('搜索常用回答')">
        </label>
        <p v-else-if="loaded" class="answers-lead">{{ $t('网申里反复要写的问题，写一次就够。填表时会直接用你保存的原话，你也可以在这里复制。') }}</p>
        <button class="secondary-button answers-pad" type="button" data-testid="open-fill-pad" :title="$t('把要填的内容放在一个置顶的小窗里，点一下就复制')" @click="desktopApi.fillPad.open()">{{ $t('填表小窗') }}</button>
        <button class="primary-button icon-label answers-new" type="button" :disabled="busy || !loaded" @click="edit()">
          <Plus :size="16" :stroke-width="1.8" aria-hidden="true" />{{ $t('新增回答') }}
        </button>
      </div>

      <div v-if="error && !editing" class="answers-notice" role="alert">
        <span>{{ $t(error) }}</span>
        <button v-if="!loaded" class="small-secondary-button" type="button" @click="load">{{ $t('重试') }}</button>
      </div>
      <div v-if="removed" class="answers-notice">
        <span>{{ $tf('已删除「{question}」', { question: removed.question }) }}</span>
        <button class="small-secondary-button" type="button" :disabled="busy" @click="undoRemove">{{ $t('撤销') }}</button>
      </div>

      <CommonAnswerEditor
        v-if="editing && !editing.id"
        :key="session" :draft="editing" :changed="changed" :busy="busy" :can-ask-model="canAskModel" :error="error"
        @save="saveAndClose" @cancel="close()"
      />

      <p v-if="!loaded && !error" class="answers-lead" role="status">{{ $t('正在读取…') }}</p>
      <p v-else-if="items.length && !shown.length" class="answers-lead" role="status">{{ $t('没有找到相关回答，换个词试试。') }}</p>

      <section v-for="group in groups" :key="group.category" class="answers-group" :aria-label="$t(group.label)">
        <h3>{{ $t(group.label) }}</h3>
        <ul>
          <template v-for="item in group.answers" :key="item.id">
            <li v-if="isEdited(item.id)">
              <CommonAnswerEditor
                :key="session" :draft="editing!" :changed="changed" :busy="busy" :can-ask-model="canAskModel" :error="error"
                @save="saveAndClose" @cancel="close(item.id)"
              />
            </li>
            <CommonAnswerCard v-else :item="item" :disabled="busy" @edit="edit(item)" @remove="remove(item)" />
          </template>
        </ul>
      </section>

      <section v-if="loaded && !search.trim() && suggestions.length" class="answers-group" :aria-label="$t('网申常见问题')">
        <h3>{{ $t(items.length ? '还没写的常见问题' : '网申常见问题') }}</h3>
        <p v-if="!items.length" class="answers-lead">{{ $t('点一条就能开始写。') }}</p>
        <ul class="answer-suggestions">
          <li v-for="suggestion in suggestions" :key="suggestion.question">
            <button type="button" :disabled="busy" @click="begin(suggestion)">
              <Plus :size="14" aria-hidden="true" /><span>{{ $t(suggestion.question) }}</span>
            </button>
          </li>
        </ul>
      </section>

      <p v-if="loaded" class="answers-lead answers-footnote">{{ $t('只保存在这台电脑上。证件号码、性别、生日、婚育、民族、宗教、残障、健康状况和疾病、现在或过去的薪资、密码和验证码不会保存，这些每次由你在网页上填写。籍贯、户口所在地、政治面貌、年龄和紧急联系人可以保存，只供你自己复制。') }}</p>
    </div>
  </section>
</template>
