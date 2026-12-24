import { inject, provide, watch, type InjectionKey } from "vue";

import type { ApplicationRecord, InterviewRound } from "@desktop/types";
import { needsResult } from "../../../../tracker/interview-reminders.js";
import { useTodayActions } from "../today/use-today-actions";
import { trackerNow } from "./tracker-clock";

type Actions = ReturnType<typeof useTodayActions>;

export interface InterviewOutcomes extends Pick<Actions, "busy" | "done" | "error" | "dismiss" | "undo"> {
  /** Over and nobody said how it went. */
  asks(item: InterviewRound): boolean;
  finish(item: InterviewRound, outcome: Parameters<Actions["finishInterview"]>[1]): void;
  missed(item: InterviewRound, reason: Parameters<Actions["missInterview"]>[1]): void;
  /** Opens the form for the round that comes after. */
  next(): void;
}

const KEY: InjectionKey<InterviewOutcomes> = Symbol("interview-outcomes");

/** The details of one application answer for a round with the same code as the page of today. */
export function provideInterviewOutcomes(input: {
  application(): ApplicationRecord;
  interviews(): readonly InterviewRound[];
  reload(): Promise<void>;
  next(): void;
}): void {
  const actions = useTodayActions(input.reload);
  // What was said about one application is not said about the next one.
  watch(() => input.application().id, () => { actions.dismiss(); actions.dismiss(); });
  const about = (interview: InterviewRound) => ({ application: input.application(), interview });
  provide(KEY, {
    busy: actions.busy, done: actions.done, error: actions.error, dismiss: actions.dismiss, undo: actions.undo,
    next: input.next,
    asks: (item) => item.applicationId === input.application().id &&
      needsResult(item, input.interviews(), input.application().status, trackerNow.value, Number.POSITIVE_INFINITY),
    finish: (item, outcome) => void actions.finishInterview(about(item), outcome),
    missed: (item, reason) => void actions.missInterview(about(item), reason),
  });
}

export const useInterviewOutcomes = (): InterviewOutcomes | null => inject(KEY, null);
