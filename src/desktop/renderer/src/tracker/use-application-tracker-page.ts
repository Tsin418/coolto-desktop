import { computed, onMounted, ref, watch } from "vue";

import type { ApplicationJdOption, ApplicationRecord, ApplicationStatus } from "@desktop/types";
import { jobsToApply } from "../../../../tracker/to-apply";
import {
  applicationsInColumn,
  type TrackerViewMode,
} from "./application-board";
import { sortApplications, useApplicationOrder } from "./application-order";
import { linkedCalendarInterviews, releaseCalendarEvents } from "./calendar-release";
import type { TrackerNavigationContext } from "./tracker-navigation";
import { useApplicationTracker } from "./use-application-tracker";
import { useRecordApplication } from "./use-record-application";
import { useStatusChange } from "./use-status-change";
import { translateFormat } from "../i18n/locale";

export function useApplicationTrackerPage(
  context: () => TrackerNavigationContext | undefined,
  /** Interviews, reminders and status events change with a delete or a status change. */
  reloadChildren: () => Promise<void> = async () => undefined,
) {
  const tracker = useApplicationTracker();
  const query = ref("");
  const activeView = ref<TrackerViewMode>("board");
  const order = useApplicationOrder(activeView);
  const transitionTarget = ref<ApplicationStatus>();
  const transitionApplication = ref<ApplicationRecord>();
  const deleteTarget = ref<ApplicationRecord>();
  const linkedInterviews = ref<string[]>([]);
  const deleteJob = ref<{ title: string; company: string }>();
  /** The delete made just before, while it can still be taken back. */
  const removed = ref<{ id: string; label: string }>();
  /** Something the user still has to do by hand. */
  const notice = ref<string>();
  const filterCleared = ref(false);
  const asset = computed(() => filterCleared.value ? undefined : context()?.asset);

  const found = (...texts: Array<string | undefined>) => {
    const value = query.value.trim().toLocaleLowerCase();
    return !value || texts.some((text) => text?.toLocaleLowerCase().includes(value));
  };
  const filtered = computed(() => {
    const only = asset.value;
    return sortApplications(tracker.applications.value.filter((application) => {
      if (only?.kind === "jd" && application.jdId !== only.id) return false;
      if (only?.kind === "resume" && application.resumeId !== only.id) return false;
      return found(application.companyName, application.roleName);
    }), order.value);
  });
  /** Saved jobs without an application; which resume they will get is still open. */
  const toApply = computed<ApplicationJdOption[]>(() => asset.value?.kind === "resume" ? []
    : jobsToApply(tracker.references.value.jds, tracker.applications.value).filter((job) =>
      (!asset.value || job.id === asset.value.id) && found(job.company, job.title)));
  const recording = useRecordApplication(tracker, () => context()?.create, () => asset.value);

  onMounted(async () => { await tracker.load(); await focusApplication(context()?.applicationId); });
  // Watches the request, not the id: the same application can be asked for twice.
  watch(context, (request) => {
    filterCleared.value = false;
    if (request?.create) recording.openCreate(request.create);
    void focusApplication(request?.applicationId);
  });

  async function focusApplication(applicationId?: string): Promise<void> {
    if (!applicationId) return;
    const find = () => tracker.applications.value.find((item) => item.id === applicationId);
    // One recorded a moment ago on another page may not be listed yet.
    if (!find()) await tracker.refresh();
    const target = find();
    if (context()?.applicationId !== applicationId) return;
    // A link to a deleted application must not close what is open.
    if (!target) return;
    tracker.selected.value = target;
    activeView.value = "calendar";
  }

  function applicationsFor(statuses: readonly ApplicationStatus[]): ApplicationRecord[] {
    return applicationsInColumn(filtered.value, statuses);
  }

  async function confirmTransition(reason: string | null): Promise<void> {
    if (!transitionApplication.value || !transitionTarget.value) return;
    try {
      await tracker.transition(transitionApplication.value, transitionTarget.value, reason);
      statusChange.superseded(transitionApplication.value.id);
      transitionApplication.value = undefined;
      transitionTarget.value = undefined;
      await reloadChildren();
    } catch { /* error is exposed by tracker */ }
  }

  const statusChange = useStatusChange({
    find: (id) => tracker.applications.value.find((item) => item.id === id),
    ask: (application, target) => {
      transitionApplication.value = application;
      transitionTarget.value = target;
    },
    save: tracker.transition,
    saved: async ([first], target) => {
      // The terms are at hand when the offer comes; the form can be closed and filled in later.
      if (target === "offer") {
        recording.offerTarget.value = tracker.applications.value.find((item) => item.id === first?.id);
      }
      await reloadChildren();
    },
  });

  function dropApplication(id: string, statuses: readonly ApplicationStatus[]): void {
    const application = tracker.applications.value.find((item) => item.id === id);
    if (application) statusChange.drop(application, statuses);
  }

  async function requestDelete(application: ApplicationRecord): Promise<void> {
    linkedInterviews.value = await linkedCalendarInterviews(application.id);
    // A failure shows in the banner; the delete then runs without taking a job along.
    deleteJob.value = await tracker.jobGoingWith(application).catch(() => undefined);
    deleteTarget.value = application;
  }

  async function confirmDelete(removeEvents = true): Promise<void> {
    const target = deleteTarget.value;
    if (!target) return;
    try {
      await tracker.remove(target);
      deleteTarget.value = undefined;
      statusChange.superseded(target.id);
      removed.value = {
        id: target.id,
        label: translateFormat("已删除：{job}", { job: `${target.companyName} · ${target.roleName}` }),
      };
      // The job may be gone with it.
      void tracker.loadReferences();
      if (linkedInterviews.value.length) {
        notice.value = await releaseCalendarEvents(target.id, removeEvents);
      }
      await reloadChildren();
    } catch { /* keep confirmation open */ }
  }

  async function undoDelete(): Promise<void> {
    const last = removed.value;
    if (!last) return;
    removed.value = undefined;
    try {
      await tracker.restore(last.id);
      await reloadChildren();
    } catch { /* error is exposed by tracker */ }
  }

  return {
    ...recording,
    activeView,
    applicationsFor,
    asset,
    clearFilter: () => { filterCleared.value = true; },
    confirmDelete,
    confirmTransition,
    deleteJob,
    deleteTarget,
    dropApplication,
    filtered,
    linkedInterviews,
    notice,
    order,
    query,
    removed,
    undoDelete,
    requestDelete,
    statusChange,
    toApply,
    tracker,
    transitionApplication,
    transitionTarget,
  };
}
