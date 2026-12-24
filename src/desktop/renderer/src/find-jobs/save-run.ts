import { shallowRef } from "vue";

import type { FoundJobView } from "../../../shared/types.js";

export interface SaveProgress { done: number; failed: number; total: number; stopping: boolean }
export interface SaveFailure { job: FoundJobView; message: string }
export interface SaveReport { text(): string; failed: boolean }

/**
 * What saving picked jobs has come to. It is kept outside the page: leaving while a long list is
 * saved neither loses the count, the stop button and the retry, nor lets it be started twice.
 */
export function createSaveRun() {
  return {
    picked: shallowRef<ReadonlySet<string>>(new Set()),
    busy: shallowRef(false),
    /** Words are made when they are shown, so they follow a language that was changed since. */
    report: shallowRef<SaveReport>(),
    progress: shallowRef<SaveProgress>(),
    failures: shallowRef<readonly SaveFailure[]>([]),
    /** The saved jobs of the last batch, offered to be applied to one after another. */
    batch: shallowRef<readonly string[]>([]),
    /** The page that shows the jobs now; a run that began on an earlier one tells this one. */
    page: undefined as undefined | { change(ids: readonly string[], value: Partial<FoundJobView>): void; saved(jdIds: string[]): void },
  };
}
export type SaveRun = ReturnType<typeof createSaveRun>;

/** The one run of the search page. */
export const searchSaveRun = createSaveRun();
