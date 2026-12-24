import { computed, onBeforeUnmount, onMounted, shallowReadonly, shallowRef } from "vue";

import type {
  ApplicationRecord, ApplicationTrackerDetail, HeldSubmissionView, JobRepositoryJd,
} from "@desktop/types";
import { isLoopbackAddress } from "../../../../agent/provider-address.js";
import { todayAgenda, type TodayJob } from "../../../../tracker/today-agenda.js";
import { ipcErrorText } from "../app/ipc-error-text";
import { desktopApi } from "../lib/desktop-api";
import { onSettingsClosed } from "../settings/open-settings";
import { trackerNow, useTrackerClock } from "../tracker/tracker-clock";
import { listAllApplications } from "../tracker/use-application-tracker";
import { useTrackerLiveRefresh } from "../tracker/use-tracker-live-refresh";
import { followUpDays } from "./follow-up-days";

interface TodayData {
  applications: ApplicationRecord[];
  detail: ApplicationTrackerDetail;
  jobs: TodayJob[];
  hasJobs: boolean;
  hasResume: boolean;
  aiReady: boolean;
  held: readonly HeldSubmissionView[];
  muted: ReadonlySet<string>;
}

/** Everything the page shows, read again whenever something on this computer changes. */
export function useToday() {
  const data = shallowRef<TodayData>();
  const error = shallowRef<string>();
  let latest = 0;

  async function load(): Promise<void> {
    const turn = ++latest;
    try {
      const next = await read();
      if (turn !== latest) return;
      data.value = next;
      error.value = undefined;
    } catch (cause: unknown) {
      if (turn === latest) error.value = ipcErrorText(cause, "没能读取今天的安排，请重试");
    }
  }

  const agenda = computed(() => data.value && todayAgenda({
    applications: data.value.applications, detail: data.value.detail, jobs: data.value.jobs,
    days: followUpDays.value, now: trackerNow.value,
  }));

  let unsubscribe = (): void => undefined;
  useTrackerClock();
  useTrackerLiveRefresh(load);
  onMounted(() => {
    unsubscribe = onSettingsClosed(() => void load());
    void load();
  });
  onBeforeUnmount(() => { latest += 1; unsubscribe(); });

  return { agenda, data: shallowReadonly(data), error: shallowReadonly(error), load };
}

async function read(): Promise<TodayData> {
  const [applications, detail, repository, provider, held, muted] = await Promise.all([
    listAllApplications(),
    desktopApi.tracker.overview(),
    desktopApi.jobAssets.get(),
    desktopApi.aiProvider.get().catch(() => undefined),
    desktopApi.agentTasks.heldSubmissions().catch(() => []),
    desktopApi.tracker.mutedInterviews().catch(() => []),
  ]);
  const active = repository.jds.filter((jd) => !jd.archived);
  return {
    applications, detail, held, muted: new Set(muted),
    jobs: active.filter((jd) => jd.applicationSummary.total === 0).map(toJob),
    hasJobs: active.length > 0,
    hasResume: repository.resumes.length + repository.deliveryResumeFiles.length > 0,
    // Unknown is not "missing": an unreadable setting must not send the user to the settings.
    aiReady: !provider || provider.hasApiKey || isLoopbackAddress(provider.baseUrl),
  };
}

function toJob(jd: JobRepositoryJd): TodayJob {
  const { delivery } = jd as { delivery?: { deadline: string | null } };
  return {
    id: jd.id, title: jd.title, company: jd.company, createdAt: jd.createdAt, deadline: delivery?.deadline ?? null,
  };
}
