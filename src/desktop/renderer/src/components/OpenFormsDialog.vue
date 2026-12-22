<script setup lang="ts">
import { useOpenForms } from "../app/use-open-forms";
import { useEscapeLayer } from "../composables/use-escape-layer";

const { asking, quit, stay } = useOpenForms();
useEscapeLayer(() => asking.value !== undefined, stay, { dialog: true });
</script>

<template>
  <!-- The form it asks about is a dialog itself, so this one goes on top. -->
  <Teleport to="body">
    <div v-if="asking" class="dialog-backdrop dialog-backdrop--topmost">
      <section class="dialog-card" role="dialog" aria-modal="true" aria-labelledby="open-forms-title" aria-describedby="open-forms-detail">
        <h2 id="open-forms-title">{{ $t('还有填写的内容没有保存') }}</h2>
        <p id="open-forms-detail">
          {{ $tf('“{forms}”还开着，Coolto 因此没有退出。返回可以先保存；直接退出，刚才填写的内容会丢失。', { forms: asking.join($t('、')) }) }}
        </p>
        <div class="dialog-actions">
          <button class="secondary-button danger-text" type="button" @click="quit">{{ $t('不保存并退出') }}</button>
          <button class="primary-button" type="button" @click="stay">{{ $t('返回保存') }}</button>
        </div>
      </section>
    </div>
  </Teleport>
</template>
