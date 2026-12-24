import { provideInterviewOutcomes } from "./interview-outcomes";
import type { useApplicationTrackerPage } from "./use-application-tracker-page";
import type { useTrackerOverview } from "./use-tracker-overview";

/** The cards of the board ask how a round went that is over; the answer is saved from there. */
export function useBoardOutcomes(
  page: ReturnType<typeof useApplicationTrackerPage>, overview: ReturnType<typeof useTrackerOverview>,
  changed: () => Promise<void>,
) {
  const find = (id: string) => page.tracker.applications.value.find((item) => item.id === id);
  return provideInterviewOutcomes({
    application: find,
    interviews: () => overview.snapshot.value.interviews,
    reload: async () => { await Promise.all([page.tracker.refresh(), changed()]); },
    // The next round is added in the details of the application.
    next: (id) => { page.tracker.selected.value = find(id); },
  });
}
