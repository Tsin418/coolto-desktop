import { computed, reactive, type Ref } from "vue";

import type { ApplicationRecord } from "../../../shared/types.js";
import { localeCode } from "../i18n/locale.js";
import type { TrackerViewMode } from "./application-board.js";

export const APPLICATION_ORDERS = ["updated", "applied", "company"] as const;
export type ApplicationOrder = (typeof APPLICATION_ORDERS)[number];

/** Each view keeps its own order: the timeline starts with the date its first column shows. */
const DEFAULTS: Record<TrackerViewMode, ApplicationOrder> = {
  board: "updated", timeline: "applied", calendar: "applied",
};

export function sortApplications(
  applications: readonly ApplicationRecord[],
  order: ApplicationOrder,
): ApplicationRecord[] {
  const newest = (left: string, right: string) => right.localeCompare(left);
  const names = new Intl.Collator(localeCode(), { numeric: true });
  return [...applications].sort((left, right) => {
    if (order === "company") {
      return names.compare(left.companyName, right.companyName) || newest(left.updatedAt, right.updatedAt);
    }
    return order === "applied"
      ? newest(left.appliedAt ?? left.createdAt, right.appliedAt ?? right.createdAt)
      : newest(left.updatedAt, right.updatedAt);
  });
}

/** The order of the view on screen, as the user last chose it. */
export function useApplicationOrder(view: Ref<TrackerViewMode>) {
  const chosen = reactive<Partial<Record<TrackerViewMode, ApplicationOrder>>>({});
  return computed<ApplicationOrder>({
    get: () => chosen[view.value] ?? saved(view.value) ?? DEFAULTS[view.value],
    set: (order) => {
      chosen[view.value] = order;
      globalThis.localStorage?.setItem(storageKey(view.value), order);
    },
  });
}

function saved(view: TrackerViewMode): ApplicationOrder | undefined {
  const value = globalThis.localStorage?.getItem(storageKey(view));
  return APPLICATION_ORDERS.find((order) => order === value);
}

function storageKey(view: TrackerViewMode): string {
  return `coolto-tracker-order-${view}`;
}
