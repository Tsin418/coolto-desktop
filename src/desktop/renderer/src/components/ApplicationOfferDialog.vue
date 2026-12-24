<script setup lang="ts">
import { computed, reactive } from "vue";

import type { ApplicationOffer, ApplicationRecord } from "@desktop/types";
import { emptyOffer } from "../../../../tracker/offer";
import { useEscapeLayer } from "../composables/use-escape-layer";
import { closeWhenUntouched } from "../tracker/close-when-untouched";
import { offerForm, offerOf } from "../tracker/offer-form";
import OfferFields from "./OfferFields.vue";

const props = defineProps<{ application: ApplicationRecord; busy?: boolean; error?: string | undefined }>();
const emit = defineEmits<{ close: []; save: [offer: ApplicationOffer | null] }>();

const form = reactive(offerForm(props.application.offer ?? emptyOffer()));
const closeFromOutside = closeWhenUntouched(form, () => props.busy, () => emit("close"));
const value = computed(() => offerOf(form));
const save = (): void => { if (value.value) emit("save", value.value); };

useEscapeLayer(() => true, () => { if (!props.busy) emit("close"); }, { dialog: true });
</script>

<template>
  <div class="dialog-backdrop" @mousedown.self="closeFromOutside">
    <form class="dialog-card tracker-child-editor" role="dialog" aria-modal="true" aria-labelledby="offer-title"
      @submit.prevent="save">
      <h2 id="offer-title">{{ $t('记录 Offer') }}</h2>
      <p class="tracker-dialog-subject">{{ application.companyName }} · {{ application.roleName }}</p>
      <OfferFields v-model="form" />
      <p v-if="error" class="tracker-dialog-error" role="alert">{{ error }}</p>
      <div class="dialog-actions">
        <button v-if="application.offer" class="secondary-button offer-clear" type="button" :disabled="busy" @click="emit('save', null)">{{ $t('清空') }}</button>
        <button class="secondary-button" type="button" :disabled="busy" @click="emit('close')">{{ application.offer ? $t('取消') : $t('以后再填') }}</button>
        <button class="primary-button" type="submit" :disabled="busy || !value">{{ busy ? $t('正在保存…') : $t('保存') }}</button>
      </div>
    </form>
  </div>
</template>
