<template>
  <div class="conflict-backdrop" @click.self="$emit('cancel')">
    <div class="conflict-modal" role="dialog" aria-modal="true" aria-labelledby="conflict-title">
      <h2 id="conflict-title" class="conflict-title">{{ $t('简历冲突') }}</h2>
      <p class="conflict-desc">
        {{ $tf('“{title}”已保存的版本和本地草稿都有新的修改。请选择处理方式：', { title }) }}
      </p>

      <div class="conflict-actions">
        <button class="conflict-btn" @click="$emit('reload')">
          <strong>{{ $t('使用已保存版本') }}</strong>
          <span>{{ $t('放弃草稿中的修改，以已保存的内容为准') }}</span>
        </button>

        <button class="conflict-btn" @click="$emit('saveAsNew')">
          <strong>{{ $t('另存为新简历') }}</strong>
          <span>{{ $t('将本地草稿保存为一份新简历，不影响原版本') }}</span>
        </button>

        <button class="conflict-btn destructive" @click="confirmOverwrite">
          <strong>{{ $t('覆盖已保存版本') }}</strong>
          <span>{{ $t('用本地草稿替换已保存的内容，此操作不可撤销') }}</span>
        </button>
      </div>

      <button class="conflict-cancel-btn" @click="$emit('cancel')">{{ $t('取消') }}</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { translate } from "../i18n/locale";

defineProps<{ title: string }>();

const emit = defineEmits<{
  reload: [];
  saveAsNew: [];
  overwrite: [];
  cancel: [];
}>();

function confirmOverwrite() {
  if (confirm(translate("确认用本地草稿覆盖已保存的内容？此操作不可撤销。"))) {
    emit("overwrite");
  }
}
</script>
