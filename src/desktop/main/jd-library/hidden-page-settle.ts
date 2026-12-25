/** When what a page shows holds still long enough to be taken. */
import type { Seen } from "./hidden-page-judge.js";

/**
 * `still`: how many looks in a row showed the same. `quiet`: no request is under way. A job with its
 * requirements is taken at once; the less a page shows, the longer it may still be loading.
 */
export function isDone(seen: Seen, still: number, quiet: boolean): boolean {
  const [whenQuiet, anyway] = seen.kind === "job" ? [2, 6]
    : seen.kind === "prose" || seen.kind === "list" ? [4, 12]
      : !("page" in seen) && (seen.problem === "login" || seen.problem === "captcha") ? [3, 8]
        : [10, 30];
  return still >= anyway || (quiet && still >= whenQuiet);
}
