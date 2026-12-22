import type { WebContents } from "electron";

import { SubmissionNotAttemptedError } from "../../../browser/submission-not-attempted.js";
import { isSubmissionTarget } from "./browser-click-guards.js";
import {
  PageClickNotPerformedError,
  performPageClick,
  readClickTargetHint,
} from "./browser-content-writer.js";

/**
 * Clicks the verified final submit control. Failures before the click are reported as
 * `SubmissionNotAttemptedError`; whatever fails from the click on may have reached the site.
 */
export async function submitPageElement(
  authorizedContents: () => WebContents,
  fillId: string,
): Promise<void> {
  let contents: WebContents;
  try {
    contents = authorizedContents();
    const hint = await readClickTargetHint(contents, fillId);
    if (!hint || !isSubmissionTarget(hint)) {
      throw new Error("browser_submit 只接受明确的 submit/send 控件");
    }
  } catch (error) {
    throw notAttempted(error);
  }
  try {
    await performPageClick(contents, fillId);
  } catch (error) {
    throw error instanceof PageClickNotPerformedError ? notAttempted(error) : error;
  }
}

function notAttempted(error: unknown): SubmissionNotAttemptedError {
  return new SubmissionNotAttemptedError(
    error instanceof Error ? error.message : "没有点击提交按钮", { cause: error },
  );
}
