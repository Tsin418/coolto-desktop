<script setup lang="ts">
import { ref } from "vue";

import type {
  MaterialApi,
  MaterialRelationProposalView,
  MaterialView,
} from "@desktop/types/material";
import { ipcErrorText } from "../app/ipc-error-text";
import MaterialExperiencePicker from "./MaterialExperiencePicker.vue";
import MaterialRelationProposal from "./MaterialRelationProposal.vue";
import type { MaterialExperiences } from "./use-material-experiences";

const props = defineProps<{
  api: MaterialApi;
  material: MaterialView;
  experiences: MaterialExperiences;
  busy?: boolean;
}>();
const emit = defineEmits<{ changed: []; error: [message: string] }>();
const chosen = ref<string[]>([]);
const proposal = ref<MaterialRelationProposalView>();
const working = ref(false);

const isBusy = () => Boolean(props.busy || working.value);

async function prepare(): Promise<void> {
  await run(async () => {
    proposal.value = await props.api.prepareRelation({
      materialId: props.material.materialId,
      classification: "classified",
      // The user links the whole material; no place in it is claimed as the source of a fact.
      // Each experience needs a citation of its own, so the further ones are numbered.
      experienceReferences: chosen.value.map((experienceId, index) => ({
        experienceId,
        citations: [{ kind: "section", sectionLabel: index ? `全文（${index + 1}）` : "全文" }],
      })),
    });
  });
}

async function approve(proposalId: string): Promise<void> {
  await run(async () => {
    const result = await props.api.approveRelation(proposalId);
    proposal.value = result.status === "approved" ? undefined : result;
    chosen.value = [];
    emit("changed");
  });
}

async function reject(proposalId: string): Promise<void> {
  await run(async () => {
    await props.api.rejectRelation(proposalId);
    proposal.value = undefined;
  });
}

async function run(work: () => Promise<void>): Promise<void> {
  working.value = true;
  try {
    await work();
  } catch (cause) {
    emit("error", ipcErrorText(cause));
  } finally {
    working.value = false;
  }
}
</script>

<template>
  <section class="material-relation-composer" aria-labelledby="material-relation-composer-title">
    <h3 id="material-relation-composer-title">{{ $t('关联到经历') }}</h3>
    <p>{{ $t('选择这份材料对应的经历。只记录关联，不改动经历的文字。') }}</p>
    <MaterialRelationProposal
      v-if="proposal"
      :proposal="proposal"
      :experiences="experiences"
      :busy="isBusy()"
      @approve="approve(proposal.proposalId)"
      @reject="reject(proposal.proposalId)"
    />
    <template v-else-if="experiences.loaded.value">
      <MaterialExperiencePicker
        v-model="chosen"
        :experiences="experiences.active.value"
        :linked-ids="material.relatedExperienceIds"
        :disabled="isBusy()"
      />
      <button v-if="chosen.length" class="secondary-button" type="button" :disabled="isBusy()" @click="prepare">
        {{ $tf('关联所选的 {count} 条经历', { count: chosen.length }) }}
      </button>
    </template>
    <p v-else>{{ experiences.error.value || $t('正在读取经历…') }}</p>
  </section>
</template>

<style scoped>
.material-relation-composer { display: grid; gap: 9px; padding: 14px 0; border-top: 1px solid var(--border); }
.material-relation-composer h3 { margin: 0; font-size: 12px; }
.material-relation-composer > p { margin: 0; color: var(--muted); font-size: 11px; line-height: 1.45; }
.material-relation-composer > button { justify-self: start; }
</style>
