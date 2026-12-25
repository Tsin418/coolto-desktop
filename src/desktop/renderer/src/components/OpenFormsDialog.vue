<script setup lang="ts">
import { computed } from "vue";

import { useOpenForms } from "../app/use-open-forms";
import { useEscapeLayer } from "../composables/use-escape-layer";
import { translate, translateFormat } from "../i18n/locale";

const { asking, goOn, stay } = useOpenForms();
useEscapeLayer(() => asking.value !== undefined, stay, { dialog: true });

const typed = computed(() => Boolean(asking.value?.forms.length));
const details = computed(() => {
  const { before, forms, work } = asking.value ?? { before: "quit", forms: [], work: undefined };
  const names = { forms: forms.join(translate("、")) };
  return [
    ...!forms.length ? [] : [before === "leave"
      ? translateFormat("“{forms}”还开着。返回可以先保存；打开别的页面，刚才填写的内容会丢失。", names)
      : translateFormat("“{forms}”还开着，Coolto 因此没有退出。返回可以先保存；直接退出，刚才填写的内容会丢失。", names)],
    ...work ? [translateFormat("{work}还没有做完。现在退出会停在这里：已经完成的会留下，其余的不会继续。", { work })] : [],
  ];
});
const goLabel = computed(() => asking.value?.before === "leave" ? "不保存，直接打开" : typed.value ? "不保存并退出" : "停下并退出");
</script>

<template>
  <!-- The form it asks about is a dialog itself, so this one goes on top. -->
  <Teleport to="body">
    <div v-if="asking" class="dialog-backdrop dialog-backdrop--topmost">
      <section class="dialog-card" role="dialog" aria-modal="true" aria-labelledby="open-forms-title" aria-describedby="open-forms-detail" data-testid="open-forms">
        <h2 id="open-forms-title">{{ $t(typed ? '还有填写的内容没有保存' : '还有事情没有做完') }}</h2>
        <div id="open-forms-detail"><p v-for="line in details" :key="line">{{ line }}</p></div>
        <div class="dialog-actions">
          <button class="secondary-button danger-text" type="button" @click="goOn">{{ $t(goLabel) }}</button>
          <button class="primary-button" type="button" @click="stay">{{ $t(typed ? '返回保存' : '继续等') }}</button>
        </div>
      </section>
    </div>
  </Teleport>
</template>
