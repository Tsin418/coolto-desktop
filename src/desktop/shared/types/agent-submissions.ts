/** A submission that may have reached the site and is not in the tracker yet. */
export interface HeldSubmissionView {
  id: string;
  jdId: string;
  company: string;
  role: string;
  resumeTitle: string;
  targetUrl: string;
  /** Where the form was filled in; the tab may be closed by now. */
  tabId: string;
  startedAt: string;
  /**
   * site_unclear: the app clicked, the site gave no clear answer.
   * user_submits: the user presses submit on the site.
   * not_recorded: known to be submitted, but the tracker record is missing.
   */
  state: "site_unclear" | "user_submits" | "not_recorded";
}

export type HeldSubmissionDecision = "submitted" | "not_submitted";

export interface HeldSubmissionResult {
  applicationId: string | null;
}

/** The local evidence behind a tracker record the app created itself. */
export interface SubmissionReceiptView {
  id: string;
  jdId: string;
  resumeId: string;
  resumeContentHash: string;
  company: string;
  role: string;
  targetUrl: string;
  siteApplicationId: string | null;
  status: "confirmed" | "pending" | "failed";
  createdAt: string;
}
