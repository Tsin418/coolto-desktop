import type { BrowserAgentController } from "../../../browser/agent-control-types.js";
import { SubmissionNotAttemptedError } from "../../../browser/submission-not-attempted.js";

/** One poll of the existing wait (browser-agent-wait clamps to its minimum). */
const BASELINE_TIMEOUT_MS = 100;
const DEFAULT_CONFIRMATION_TIMEOUT_MS = 15_000;

export interface SubmissionConfirmationCondition {
  kind: "url" | "text" | "element";
  value: string;
  timeoutMs?: number;
}

export type SubmissionOutcome = "confirmed" | "uncertain" | "not_attempted";

/**
 * Clicks the verified submit control and reports whether the site confirmed
 * it. The model-chosen condition is checked before the click too: if it was
 * already true (e.g. text "Application" on a "Submit Application" form, or a
 * substring of the form URL), seeing it afterwards proves nothing, so the
 * result is uncertain (pending receipt) rather than confirmed.
 */
export async function clickAndConfirmSubmission(
  browser: BrowserAgentController,
  submitFillId: string,
  condition: SubmissionConfirmationCondition,
): Promise<SubmissionOutcome> {
  const alreadyMet = await browser.waitFor({
    kind: condition.kind, value: condition.value, timeoutMs: BASELINE_TIMEOUT_MS,
  }).then(() => true, () => false);
  try {
    await browser.submitElement(submitFillId);
    await browser.waitFor({
      kind: condition.kind,
      value: condition.value,
      timeoutMs: condition.timeoutMs ?? DEFAULT_CONFIRMATION_TIMEOUT_MS,
    });
  } catch (error) {
    return error instanceof SubmissionNotAttemptedError ? "not_attempted" : "uncertain";
  }
  return alreadyMet ? "uncertain" : "confirmed";
}
