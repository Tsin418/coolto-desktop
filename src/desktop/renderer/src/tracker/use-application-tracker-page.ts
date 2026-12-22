import { computed, onMounted, ref, watch } from "vue";

import type {
  ApplicationRecord,
  ApplicationStatus,
  ApplicationUpdateInput,
  ApplicationWriteProposal,
} from "@desktop/types";
import {
  applicationsInColumn,
  type TrackerViewMode,
} from "./application-board";
import { sortApplications, useApplicationOrder } from "./application-order";
import { linkedCalendarInterviews, releaseCalendarEvents } from "./calendar-release";
import type { TrackerNavigationContext } from "./tracker-navigation";
import { useApplicationTracker } from "./use-application-tracker";
import { useStatusChange } from "./use-status-change";

export function useApplicationTrackerPage(
  context: () => TrackerNavigationContext | undefined,
  /** Interviews, reminders and status events change with a delete or a status change. */
  reloadChildren: () => Promise<void> = async () => undefined,
) {
  const tracker = useApplicationTracker();
  const query = ref("");
  const activeView = ref<TrackerViewMode>("board");
  const order = useApplicationOrder(activeView);
  const createOpen = ref(Boolean(context()?.create));
  const createProposal = ref<ApplicationWriteProposal>();
  const correctionProposal = ref<ApplicationWriteProposal>();
  const transitionTarget = ref<ApplicationStatus>();
  const transitionApplication = ref<ApplicationRecord>();
  const deleteTarget = ref<ApplicationRecord>();
  const linkedInterviews = ref<string[]>([]);
  /** Something the user still has to do by hand. */
  const notice = ref<string>();
  const filterCleared = ref(false);
  const asset = computed(() => filterCleared.value ? undefined : context()?.asset);

  const filtered = computed(() => {
    const value = query.value.trim().toLocaleLowerCase();
    return sortApplications(tracker.applications.value.filter((application) => {
      const only = asset.value;
      if (only?.kind === "jd" && application.jdId !== only.id) return false;
      if (only?.kind === "resume" && application.resumeId !== only.id) return false;
      return !value || [application.companyName, application.roleName].some((text) =>
        text.toLocaleLowerCase().includes(value),
      );
    }), order.value);
  });
  const createInitial = computed(() => {
    if (context()?.create) return context()?.create;
    if (asset.value?.kind === "jd") return { jdId: asset.value.id };
    if (asset.value?.kind === "resume") return { resumeId: asset.value.id };
    return undefined;
  });

  onMounted(async () => { await tracker.load(); focusApplication(context()?.applicationId); });
  // Watches the request, not the id: the same application can be asked for twice.
  watch(context, (request) => {
    filterCleared.value = false;
    focusApplication(request?.applicationId);
  });
  // A job or resume saved elsewhere since the tracker was opened belongs in the form too.
  watch(createOpen, (open) => { if (open) void tracker.loadReferences(); });

  function focusApplication(applicationId?: string): void {
    if (!applicationId) return;
    const target = tracker.applications.value.find((item) => item.id === applicationId);
    // A link to a deleted application must not close what is open.
    if (!target) return;
    tracker.selected.value = target;
    activeView.value = "calendar";
  }

  function applicationsFor(statuses: readonly ApplicationStatus[]): ApplicationRecord[] {
    return applicationsInColumn(filtered.value, statuses);
  }

  function prepareTransition(application: ApplicationRecord, target: ApplicationStatus): void {
    transitionApplication.value = application;
    transitionTarget.value = target;
  }

  async function confirmTransition(reason: string | null): Promise<void> {
    if (!transitionApplication.value || !transitionTarget.value) return;
    try {
      await tracker.transition(transitionApplication.value, transitionTarget.value, reason);
      transitionApplication.value = undefined;
      transitionTarget.value = undefined;
      await reloadChildren();
    } catch { /* error is exposed by tracker */ }
  }

  const statusChange = useStatusChange({
    advance: prepareTransition,
    save: async (application, target, reason, correction) => {
      await tracker.transition(application, target, reason, correction);
      await reloadChildren();
    },
  });

  function dropApplication(id: string, statuses: readonly ApplicationStatus[]): void {
    const application = tracker.applications.value.find((item) => item.id === id);
    if (application) statusChange.drop(application, statuses);
  }

  async function updateSelected(changes: ApplicationUpdateInput): Promise<void> {
    const current = tracker.selected.value;
    if (!current) return;
    try {
      const merged = await tracker.reconcile(current, changes);
      if (current.jdId !== changes.jdId || current.resumeId !== changes.resumeId
        || (current.resumeFileId ?? null) !== (changes.resumeFileId ?? null)) {
        correctionProposal.value = await tracker.prepareUpdate(current.id, merged);
      } else {
        await tracker.update(current.id, merged);
      }
    } catch { /* keep editor open */ }
  }

  async function prepareCreate(
    input: Parameters<typeof tracker.prepareCreate>[0],
  ): Promise<void> {
    try {
      createProposal.value = await tracker.prepareCreate(input);
    } catch { /* keep form open */ }
  }

  async function executeCreate(proposalId: string): Promise<void> {
    try {
      tracker.selected.value = await tracker.executeProposal(proposalId);
      createProposal.value = undefined;
      createOpen.value = false;
    } catch { /* keep proposal open */ }
  }

  async function executeCorrection(proposalId: string): Promise<void> {
    try {
      tracker.selected.value = await tracker.executeProposal(proposalId);
      correctionProposal.value = undefined;
    } catch { /* keep proposal open */ }
  }

  async function requestDelete(application: ApplicationRecord): Promise<void> {
    linkedInterviews.value = await linkedCalendarInterviews(application.id);
    deleteTarget.value = application;
  }

  async function confirmDelete(removeEvents = true): Promise<void> {
    const target = deleteTarget.value;
    if (!target) return;
    try {
      await tracker.remove(target);
      deleteTarget.value = undefined;
      if (linkedInterviews.value.length) {
        notice.value = await releaseCalendarEvents(target.id, removeEvents);
      }
      await reloadChildren();
    } catch { /* keep confirmation open */ }
  }

  return {
    activeView,
    applicationsFor,
    asset,
    clearFilter: () => { filterCleared.value = true; },
    confirmDelete,
    confirmTransition,
    correctionProposal,
    createInitial,
    createOpen,
    createProposal,
    deleteTarget,
    dropApplication,
    executeCorrection,
    executeCreate,
    filtered,
    linkedInterviews,
    notice,
    order,
    prepareCreate,
    prepareTransition,
    query,
    requestDelete,
    statusChange,
    tracker,
    transitionApplication,
    transitionTarget,
    updateSelected,
  };
}
