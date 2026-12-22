import { shallowRef, type Ref } from "vue";

import type { ApplicationRecord, InterviewRound } from "@desktop/types";

type LoopKind = "follow_up" | "briefing";

/** The follow-up or briefing task being set up; keeps its application when the panel moves on. */
export function useTrackerLoop(selected: Ref<ApplicationRecord | undefined>) {
  const loop = shallowRef<{
    kind: LoopKind; interviews: InterviewRound[]; application: ApplicationRecord;
  }>();

  function startLoop(kind: LoopKind, interviews: InterviewRound[]): void {
    if (selected.value) loop.value = { kind, interviews, application: selected.value };
  }

  return { loop, startLoop };
}
