<script setup lang="ts">
import { TriangleAlert } from "@lucide/vue";
import { computed } from "vue";

import { modelConcern, type ModelConcern } from "../../../../agent/provider-model-names.js";

/** One sentence under a model that is unlikely to work. It does not stop anyone. */
const props = defineProps<{ baseUrl: string; model: string }>();
const TEXTS: Record<ModelConcern, string> = {
  notChat: "这个名字像是图像、语音或向量模型，不能用来聊天和执行操作。建议换一个对话模型。",
  noTools: "这个模型在这个接口上不能执行操作（工具调用），建议换一个模型，例如名字带 luna 或 terra 的。",
  smallWindow: "这个模型一次能读的内容太少，长对话和写简历容易中断。建议换一个上下文 64K 以上的模型。",
};
const concern = computed(() => modelConcern(props.baseUrl, props.model));
</script>

<template>
  <p v-if="concern" class="ai-provider-note attention" role="status">
    <TriangleAlert :size="15" aria-hidden="true" /><span>{{ $t(TEXTS[concern]) }}</span>
  </p>
</template>
