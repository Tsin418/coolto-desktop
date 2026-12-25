import { computed, onBeforeUnmount, onMounted, shallowReadonly, shallowRef } from "vue";

import type {
  ApplicationRecord, ApplicationTrackerDetail, HeldSubmissionView, JobRepositoryJd,
} from "@desktop/types";
import { isLoopbackAddress } from "../../../../agent/provider-address.js";
import { jobHint } from "../../../../jd/job-hint.js";
import { todayAgenda, type TodayJob } from "../../../../tracker/today-agenda.js";
import { rankJobs } from "../apply/apply-priority";
import { readDirection } from "../apply/read-direction";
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
  /** The order to apply in, and why, by job. */
  reasons: ReadonlyMap<string, string>;
  hasJobs: boolean;
  hasResume: boolean;
  /** A resume is kept as a file and nothing was made from it yet. */
  unorganised: boolean;
  aiReady: boolean;
  held: readonly HeldSubmissionView[];
  muted: ReadonlySet<string>;
}

/** Everything the page shows, read again whenever something on this computer changes. */
export function useToday() {
  const data = shallowRef<TodayData>();
  const error = shallowRef<string>();
  let newest: Promise<void> | undefined;

  /** Ends once the page shows what is saved now, also when another read overtook this one. */
  function load(): Promise<void> {
    const turn: Promise<void> = read().then((next) => {
      if (turn !== newest) return newest;
      data.value = next;
      error.value = undefined;
      return undefined;
    }, (cause: unknown) => {
      if (turn !== newest) return newest;
      error.value = ipcErrorText(cause, "没能读取今天的安排，请重试");
      return undefined;
    });
    return newest = turn;
  }

  const agenda = computed(() => {
    if (!data.value) return undefined;
    const found = todayAgenda({
      applications: data.value.applications, detail: data.value.detail, jobs: data.value.jobs,
      days: followUpDays.value, now: trackerNow.value,
    });
    const order = [...data.value.reasons.keys()];
    return { ...found, jobs: found.jobs.sort((left, right) => order.indexOf(left.id) - order.indexOf(right.id)) };
  });

  let unsubscribe = (): void => undefined;
  useTrackerClock();
  useTrackerLiveRefresh(load);
  onMounted(() => {
    unsubscribe = onSettingsClosed(() => void load());
    void load();
  });
  onBeforeUnmount(() => { newest = undefined; unsubscribe(); });

  return { agenda, data: shallowReadonly(data), error: shallowReadonly(error), load };
}

async function read(): Promise<TodayData> {
  const [applications, detail, repository, provider, held, muted, experiences, direction] = await Promise.all([
    listAllApplications(),
    desktopApi.tracker.overview(),
    desktopApi.jobAssets.get(),
    desktopApi.aiProvider.get().catch(() => undefined),
    desktopApi.agentTasks.heldSubmissions().catch(() => []),
    desktopApi.tracker.mutedInterviews().catch(() => []),
    desktopApi.experiences.search({ status: "active", limit: 1 }).catch(() => ({ items: [] })),
    readDirection(),
  ]);
  const active = repository.jds.filter((jd) => !jd.archived);
  const open = active.filter((jd) => jd.applicationSummary.total === 0 && !held.some((item) => item.jdId === jd.id));
  return {
    applications, detail, held, muted: new Set(muted),
    // One that may already be sent is asked about above; offering it again would send it twice.
    jobs: open.map(toJob),
    reasons: new Map(rankJobs(open, direction).map(({ id, reason }) => [id, reason])),
    hasJobs: active.length > 0,
    // A resume read in the chat leaves experiences, from which one is written for each job.
    hasResume: repository.resumes.length + repository.deliveryResumeFiles.length + experiences.items.length > 0,
    unorganised: repository.deliveryResumeFiles.length > 0 && !repository.resumes.length && !experiences.items.length,
    // Unknown is not "missing": an unreadable setting must not send the user to the settings.
    aiReady: !provider || provider.hasApiKey || isLoopbackAddress(provider.baseUrl),
  };
}

function toJob(jd: JobRepositoryJd): TodayJob {
  const { delivery } = jd as { delivery?: { deadline: string | null } };
  return {
    id: jd.id, title: jd.title, company: jd.company, ...(jd.company ? {} : { hint: jobHint(jd) }), createdAt: jd.createdAt, deadline: delivery?.deadline ?? null,
  };
}
