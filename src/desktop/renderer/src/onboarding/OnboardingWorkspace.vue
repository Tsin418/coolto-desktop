<script setup lang="ts">
import { computed, ref, watch } from "vue";

import type { JobRepositoryNavigationState } from
  "../job-assets/job-repository-navigation";
import type { AppShell } from "../app/use-app-shell";
import AppChatWorkspace from "../app/AppChatWorkspace.vue";
import ApplicationTrackerView from "../components/ApplicationTrackerView.vue";
import DataRestoreDialog from "../components/DataRestoreDialog.vue";
import ExperienceLibraryView from "../components/ExperienceLibraryView.vue";
import JobRepositoryView from "../components/JobRepositoryView.vue";
import WorkspacePageHeader from "../components/WorkspacePageHeader.vue";
import OnboardingGuideBar from "./OnboardingGuideBar.vue";
import OnboardingSkipDialog from "./OnboardingSkipDialog.vue";
import type { OnboardingController } from "./use-onboarding";
import { SAMPLE_JD_ID } from "./onboarding-sample-api";
import { translate } from "../i18n/locale";

const props = defineProps<{
  shell: AppShell;
  controller: OnboardingController;
}>();

const experienceSeen = ref(false);
const applicationSeen = ref(false);
const composerFocused = ref(false);
const skipDialogOpen = ref(false);
const restoreOpen = ref(false);
const navigation = ref<JobRepositoryNavigationState>({
  view: "jobs",
  query: "",
  jobFilter: "",
  resumeFilter: "",
  sort: "recent",
  selectedJdId: SAMPLE_JD_ID,
  selectedResumeId: null,
  detailOpen: true,
});

const step = computed(() => props.controller.status.value?.step);
const stepIndex = computed(() => {
  if (step.value === "welcome") return 1;
  if (step.value === "experience") return 2;
  if (step.value === "resume") return 3;
  if (step.value === "browser" || step.value === "browser_review") return 4;
  return 5;
});

watch(step, (next) => {
  if (next === "experience") experienceSeen.value = false;
  if (next === "tracker") applicationSeen.value = false;
});

const guide = computed(() => {
  switch (step.value) {
    case "welcome": return {
      title: composerFocused.value
        ? "示例指令正在填入聊天框"
        : "先从聊天框开始使用 Coolto",
      description: composerFocused.value
        ? "文字填好后，点输入框右下角的发送按钮。"
        : "在聊天框里告诉 Coolto 你想做什么。点击下方输入框试试。",
      action: undefined,
      secondary: "从另一台电脑恢复",
    };
    case "experience": return {
      title: "在“我的资料”里查看你的经历",
      description: experienceSeen.value
        ? "每条经历只存一次，之后可以用在不同岗位的简历里。"
        : "请先点击任意一条示例经历，查看职责、方法和成果。",
      action: experienceSeen.value ? "继续到示例岗位" : undefined,
    };
    case "resume": return {
      title: "从岗位准备一份简历",
      description: "点击 Nova Labs 示例岗位里的“准备岗位简历”。示例结果是预先写好的，不会调用模型。",
      action: undefined,
    };
    case "browser": return {
      title: "示例简历已打开",
      description: "下一步会在内置浏览器里打开一个本机的测试申请页。",
      action: "打开并填写测试页面",
    };
    case "browser_review": return {
      title: "请在内置浏览器里检查填写结果",
      description: "在页面上逐项接受或拒绝，完成后会自动进入投递记录。",
      action: undefined,
      secondary: "重新打开测试页面",
    };
    case "tracker": return {
      title: "在“投递与面试”里查看刚才的记录",
      description: applicationSeen.value
        ? "以后可以在这里用看板、时间轴和日历跟进进度。"
        : "点击 Nova Labs 示例投递卡片查看详情。",
      action: applicationSeen.value ? "继续下一步" : undefined,
    };
    case "complete": return {
      title: "体验完成。现在，放入你自己的资料",
      description: "上传现有简历、实习文章或成果文件，也可以粘贴相关网页链接；详细内容会自动整理进你的经历。",
      action: "清理示例并开始添加经历",
      secondary: "稍后再说",
    };
    default: return { title: "正在准备引导", description: "请稍候。" };
  }
});

async function primaryAction(): Promise<void> {
  if (step.value === "experience" && experienceSeen.value) {
    await props.controller.advance("view_sample_experience");
  } else if (step.value === "browser") {
    await props.controller.openBrowserDemo();
  } else if (step.value === "tracker" && applicationSeen.value) {
    await props.controller.advance("view_sample_application");
  } else if (step.value === "complete") {
    await props.controller.complete(true);
  }
}

async function secondaryAction(): Promise<void> {
  if (step.value === "welcome") restoreOpen.value = true;
  else if (step.value === "browser_review") await props.controller.reopenBrowserDemo();
  else if (step.value === "complete") await props.controller.complete(false);
}

async function confirmSkip(): Promise<void> {
  if (await props.controller.skip()) skipDialogOpen.value = false;
}

async function sendGuidedPrompt(): Promise<void> {
  if (step.value === "welcome") {
    await props.controller.advance("accept_sample_profile");
  }
}

const guidedPrompt = computed(() => composerFocused.value
  ? translate("请使用准备好的示例资料，带我体验如何保存经历、根据 JD 生成简历并追踪投递。")
  : undefined);

async function generateResume(
  action: "generate" | "match",
  jdId: string,
): Promise<void> {
  if (action === "generate" && jdId === SAMPLE_JD_ID) {
    await props.controller.advance("generate_sample_resume");
  }
}
</script>

<template>
  <main class="main-workspace onboarding-workspace">
    <div v-if="controller.checking.value" class="onboarding-page-state">
      <span class="boot-pulse" aria-hidden="true" />
      <strong>{{ $t('正在准备引导…') }}</strong>
    </div>
    <div v-else-if="controller.error.value && !controller.active.value" class="onboarding-page-state" role="alert">
      <strong>{{ $t('首次体验暂时无法启动') }}</strong>
      <span>{{ controller.error.value }}</span>
      <div class="onboarding-page-actions">
        <button class="secondary-button" type="button" :disabled="controller.busy.value"
          @click="skipDialogOpen = true">
          {{ $t('跳过引导') }}
        </button>
        <button class="primary-button" type="button" @click="controller.retry">{{ $t('重试') }}</button>
      </div>
    </div>
    <template v-else>
      <WorkspacePageHeader v-if="step === 'experience' || step === 'resume'"
        :title="step === 'experience' ? $t('经历') : $t('我的岗位')" @toggle-sidebar="shell.showSidebar" />
      <ExperienceLibraryView
        v-if="step === 'experience'"
        :import-focus="undefined"
        @selected="experienceSeen = true"
      />
      <JobRepositoryView
        v-else-if="step === 'resume'"
        :navigation="navigation"
        @navigate="navigation = $event"
        @agent="generateResume"
      />
      <ApplicationTrackerView
        v-else-if="step === 'tracker' || step === 'complete'"
        :context="{}"
        @toggle-sidebar="shell.showSidebar"
        @application-opened="applicationSeen = true"
      />
      <AppChatWorkspace
        v-else
        :shell="shell"
        :composer-disabled="step !== 'welcome'"
        :composer-guided="step === 'welcome'"
        :composer-guided-text="guidedPrompt"
        :composer-guided-highlight="step === 'welcome'"
        @composer-focus="composerFocused = true"
        @composer-send="sendGuidedPrompt"
      />
      <OnboardingGuideBar
        v-if="step && step !== 'completed'"
        :index="stepIndex"
        :title="guide.title"
        :description="guide.description"
        :action-label="guide.action"
        :secondary-label="guide.secondary"
        skip-label="跳过引导"
        :busy="controller.busy.value"
        :error="controller.error.value"
        :above-composer="step === 'welcome'"
        @action="primaryAction"
        @secondary="secondaryAction"
        @skip="skipDialogOpen = true"
      />
    </template>
    <OnboardingSkipDialog
      v-if="skipDialogOpen"
      :busy="controller.busy.value"
      :error="controller.error.value"
      @close="skipDialogOpen = false"
      @confirm="confirmSkip"
    />
    <DataRestoreDialog v-if="restoreOpen" :api="shell.desktopApi" @close="restoreOpen = false" />
  </main>
</template>

<style scoped>
.onboarding-workspace { position: relative; min-width: 0; overflow: hidden; }
.onboarding-page-state {
  display: grid;
  height: 100%;
  place-content: center;
  justify-items: center;
  gap: 10px;
  padding: 28px;
  color: var(--text-soft);
  text-align: center;
}
.onboarding-page-state strong { color: var(--text); }
.onboarding-page-actions { display: flex; gap: 8px; }
</style>
