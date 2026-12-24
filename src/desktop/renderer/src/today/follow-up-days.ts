import { shallowReadonly, shallowRef } from "vue";

import { DEFAULT_FOLLOW_UP_DAYS, type FollowUpDays } from "../../../../tracker/today-follow-up.js";

const STORAGE_KEY = "coolto-follow-up-days";
const MOST_DAYS = 90;
type Storage = Pick<globalThis.Storage, "getItem" | "setItem">;
const storage = (): Storage | undefined => (globalThis as { window?: { localStorage?: Storage } }).window?.localStorage;

const days = shallowRef<FollowUpDays>(read());
/** How long the user waits for an answer before the page asks to follow up. */
export const followUpDays = shallowReadonly(days);

export function setFollowUpDays(change: Partial<FollowUpDays>): void {
  days.value = valid({ ...days.value, ...change });
  try { storage()?.setItem(STORAGE_KEY, JSON.stringify(days.value)); } catch { /* kept until the app closes */ }
}

function read(): FollowUpDays {
  try { return valid(JSON.parse(storage()?.getItem(STORAGE_KEY) ?? "{}") as Partial<FollowUpDays>); }
  catch { return { ...DEFAULT_FOLLOW_UP_DAYS }; }
}

function valid(value: Partial<FollowUpDays> | null): FollowUpDays {
  const whole = (key: keyof FollowUpDays) => {
    const number = Math.round(Number(value?.[key]));
    return number >= 1 && number <= MOST_DAYS ? number : DEFAULT_FOLLOW_UP_DAYS[key];
  };
  return { applied: whole("applied"), screening: whole("screening"), interviewed: whole("interviewed") };
}
