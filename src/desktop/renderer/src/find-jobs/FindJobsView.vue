<script setup lang="ts">
import { BriefcaseBusiness, Search } from "@lucide/vue";
import { ref, watch } from "vue";

import type { AppShell } from "../app/use-app-shell";
import type { FindJobsTab } from "../app/use-pages";
import JobRepositoryView from "../components/JobRepositoryView.vue";
import SegmentViewTransition from "../components/SegmentViewTransition.vue";
import WorkspacePageHeader from "../components/WorkspacePageHeader.vue";
import JobSearchPane from "./JobSearchPane.vue";

const props = defineProps<{ shell: AppShell }>();
const {
  findJobsTab, jobsSaved, openApply, openApplyQueue, openAsset, openRepositoryTracker, repositoryNavigation, repositoryVisit,
  showChat, showFindJobs, showSidebar, startJdAction, updateRepositoryNavigation,
} = props.shell;

const tabs = [
  { key: "search", label: "搜索岗位", icon: Search },
  { key: "mine", label: "我的岗位", icon: BriefcaseBusiness },
] as const satisfies ReadonlyArray<{ key: FindJobsTab; label: string; icon: unknown }>;

const jobs = ref<InstanceType<typeof JobRepositoryView>>();

/** The dialog that adds a job belongs to the list, which comes when the search has slid away. */
let adding = false;
function addJob(): void {
  adding = true;
  showFindJobs("mine");
}
watch(jobs, (list) => {
  if (list && adding) list.addJob();
  if (list) adding = false;
});
watch(findJobsTab, (tab) => { if (tab === "search") adding = false; });
</script>

<template>
  <div class="workspace-page">
    <WorkspacePageHeader v-model:tab="findJobsTab" :title="$t('找岗位')" :tabs="tabs" :tabs-label="$t('找岗位')"
      @toggle-sidebar="showSidebar" />
    <SegmentViewTransition :view-key="findJobsTab" :order="tabs.map(({ key }) => key)">
      <JobSearchPane
        v-if="findJobsTab === 'search'"
        @saved="jobsSaved"
        @open-job="openAsset('jd', $event)"
        @apply="openApply"
        @apply-many="openApplyQueue"
        @add-job="addJob"
      />
      <JobRepositoryView
        v-else
        ref="jobs"
        :key="repositoryVisit"
        :navigation="repositoryNavigation.jobs"
        @navigate="updateRepositoryNavigation"
        @apply="openApply"
        @apply-many="openApplyQueue"
        @show-asset="openAsset"
        @agent="startJdAction"
        @record="(initial, asset) => openRepositoryTracker('jobs', asset, initial)"
        @tracker="openRepositoryTracker('jobs', $event)"
        @open-chat="showChat"
      />
    </SegmentViewTransition>
  </div>
</template>
