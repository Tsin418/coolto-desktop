import { inject, provide, watch, type InjectionKey } from "vue";

import type { ApplicationRecord, InterviewRound } from "@desktop/types";
import { answerableEarly, needsResult } from "../../../../tracker/interview-reminders.js";
import { useTodayActions } from "../today/use-today-actions";
import { trackerNow } from "./tracker-clock";

type Actions = ReturnType<typeof useTodayActions>;

export interface InterviewOutcomes extends Pick<Actions, "awaitOffer" | "busy" | "done" | "error" | "dismiss" | "undo"> {
  /** Over and nobody said how it went. */
  asks(item: InterviewRound): boolean;
  /** The result may be written down before its time, on asking. */
  early(item: InterviewRound): boolean;
  finish(item: InterviewRound, outcome: Parameters<Actions["finishInterview"]>[1]): void;
  missed(item: InterviewRound, reason: Parameters<Actions["missInterview"]>[1]): void;
  /** Opens the form for the round that comes after. */
  next(applicationId: string): void;
}

const KEY: InjectionKey<InterviewOutcomes> = Symbol("interview-outcomes");

/** The board and the details answer for a round with the same code as the page of today. */
export function provideInterviewOutcomes(input: {
  application(id: string): ApplicationRecord | undefined;
  /** The one application on screen, when there is only one. */
  shown?(): string;
  interviews(): readonly InterviewRound[];
  reload(): Promise<void>;
  next(applicationId: string): void;
}): InterviewOutcomes {
  const actions = useTodayActions(input.reload);
  // What was said about one application is not said about the next one.
  if (input.shown) watch(input.shown, () => { actions.dismiss(); actions.dismiss(); });
  const answer = (interview: InterviewRound, act: (item: Parameters<Actions["finishInterview"]>[0]) => unknown) => {
    const application = input.application(interview.applicationId);
    if (application) void act({ application, interview });
  };
  const outcomes: InterviewOutcomes = {
    busy: actions.busy, done: actions.done, error: actions.error, dismiss: actions.dismiss, undo: actions.undo,
    awaitOffer: actions.awaitOffer, next: input.next,
    asks: (item) => needsResult(item, input.interviews(), input.application(item.applicationId)?.status,
      trackerNow.value, Number.POSITIVE_INFINITY),
    early: (item) => answerableEarly(item, input.interviews(), input.application(item.applicationId)?.status),
    finish: (item, outcome) => answer(item, (about) => actions.finishInterview(about, outcome)),
    missed: (item, reason) => answer(item, (about) => actions.missInterview(about, reason)),
  };
  provide(KEY, outcomes);
  return outcomes;
}

export const useInterviewOutcomes = (): InterviewOutcomes | null => inject(KEY, null);
