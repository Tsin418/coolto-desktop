<script setup lang="ts">
/** Takes a job pasted or dropped on a page of jobs, and waits there for the next one. */
import { CircleCheck } from "@lucide/vue";
import { onBeforeUnmount, ref, shallowRef } from "vue";

import type { JdFormInput } from "@desktop/types";
import type { PostingPart } from "../../../../jd/several-postings";
import type { AppShell } from "../app/use-app-shell";
import JobRepositoryJdDialog from "../components/JobRepositoryJdDialog.vue";
import { useJdMaintenance } from "../job-assets/use-jd-maintenance";
import type { JdSeed } from "./paste-seed";
import { usePagePaste } from "./use-page-paste";
import "./paste-job.css";

const SHOWN_MS = 6_000;

const props = defineProps<{ shell: AppShell }>();
const { activeView, closeApply, jobsSaved, openAsset } = props.shell;
const seed = shallowRef<JdSeed>();
const collected = ref<{ jdId: string; name: string }>();
let saving = "";
let timer: ReturnType<typeof setTimeout> | undefined;

function forget(): void {
  clearTimeout(timer);
  collected.value = undefined;
}

const adding = useJdMaintenance({
  load: async () => undefined,
  // Saved: the page stays, so the next job can be pasted at once.
  show: (jdId) => {
    collected.value = { jdId, name: saving };
    clearTimeout(timer);
    timer = setTimeout(forget, SHOWN_MS);
    // The list, on screen or not, chooses this job: applying from it must not go to another one.
    jobsSaved([jdId]);
  },
  setError: () => undefined,
});

usePagePaste((next) => {
  forget();
  seed.value = next;
  adding.openCreate();
});

function save(input: JdFormInput, rest: PostingPart[]): void {
  saving = [input.title, input.company].filter(Boolean).join(" · ");
  void adding.save(input, rest);
}

function look(jdId: string): void {
  forget();
  adding.close();
  // The panel would lie over the job; a queue keeps its place.
  closeApply();
  openAsset("jd", jdId);
}

onBeforeUnmount(forget);
</script>

<template>
  <!-- After the apply panel, which it may lie over: Escape goes to the last dialog. -->
  <Teleport v-if="adding.editing.value" to="body">
    <JobRepositoryJdDialog
      :key="adding.editing.value.parts?.length ?? 0"
      :seed="adding.editing.value.parts ? undefined : seed"
      :parts="adding.editing.value.parts"
      :proposal="adding.proposal.value"
      :busy="adding.busy.value"
      :error="adding.error.value"
      @close="adding.close"
      @save="save"
      @confirm="adding.confirm"
      @back="adding.back"
      @existing="look"
    />
  </Teleport>
  <div v-if="collected" class="job-collected" :class="{ 'in-chat': activeView === 'chat' }" role="status" data-testid="job-collected">
    <CircleCheck :size="16" aria-hidden="true" />
    <span>{{ $tf('已收下：{job}', { job: collected.name }) }}</span>
    <button type="button" class="small-secondary-button" @click="look(collected.jdId)">{{ $t('查看') }}</button>
  </div>
</template>
