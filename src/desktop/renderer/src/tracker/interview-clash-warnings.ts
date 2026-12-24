import { computed, inject, provide, type ComputedRef, type InjectionKey } from "vue";

import type { ApplicationRecord, InterviewRound } from "@desktop/types";
import { interviewClashes } from "../../../../tracker/interview-clash.js";
import { translateFormat } from "../i18n/locale.js";
import { dayTime } from "./schedule-time.js";

type Slot = Parameters<typeof interviewClashes>[0];
type Warnings = (slot: Slot) => string[];
const KEY: InjectionKey<ComputedRef<Warnings>> = Symbol("interview-clashes");

/** Lets every editor and list below tell when two employers want the same hour. */
export function provideInterviewClashes(
  interviews: () => readonly InterviewRound[], applications: () => readonly ApplicationRecord[],
): ComputedRef<Warnings> {
  const warnings = computed<Warnings>(() => {
    // An interview left on record with an employer who said no takes nobody's time.
    const names = new Map(applications().filter((item) => item.status !== "rejected")
      .map((item) => [item.id, item.companyName]));
    const all = interviews().filter((item) => names.has(item.applicationId));
    return (slot) => interviewClashes(slot, all).map(({ interview, overlaps }) => translateFormat(
      overlaps ? "和{company}的面试时间重叠（{time}）" : "和{company}的面试间隔不到 30 分钟（{time}）",
      { company: names.get(interview.applicationId)!, time: dayTime(interview.scheduledAt!) }));
  });
  provide(KEY, warnings);
  return warnings;
}

export function useInterviewClashes(): Warnings {
  const warnings = inject(KEY, undefined);
  return (slot) => warnings?.value(slot) ?? [];
}
