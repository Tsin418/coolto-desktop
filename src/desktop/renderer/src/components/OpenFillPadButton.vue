<script setup lang="ts">
import { PictureInPicture2 } from "@lucide/vue";

defineEmits<{ open: [] }>();
</script>

<template>
  <button class="small-secondary-button icon-label" type="button" data-testid="open-fill-pad"
    :title="$t('把要填的内容放在一个置顶的小窗里，点一下就复制')" @click="$emit('open')">
    <PictureInPicture2 :size="14" aria-hidden="true" />{{ $t('填表小窗') }}
  </button>
</template>
