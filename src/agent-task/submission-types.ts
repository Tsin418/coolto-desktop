export interface SubmissionIntentV1 {
  version: 1;
  id: string;
  ownerId: string;
  taskId: string;
  runId: string;
  actionTokenId: string | null;
  applicationProposalId: string;
  jdId: string;
  resumeId: string;
  resumeTitle: string;
  resumeContentHash: string;
  company: string;
  role: string;
  targetUrl: string;
  tabId: string;
  submitFillId: string;
  preparedAt: string;
  expiresAt: string;
  confirmedByUserAt: string | null;
  rejectedByUserAt: string | null;
  startedAt: string | null;
  submissionReceiptId: string | null;
  /** "user": the host may not click submit on this site, so the user presses it. */
  submitBy?: "app" | "user";
}

export interface SubmissionReceiptV1 {
  version: 1;
  id: string;
  ownerId: string;
  taskId: string;
  runId: string;
  intentId: string;
  actionReceiptId: string;
  jdId: string;
  resumeId: string;
  resumeContentHash: string;
  company: string;
  role: string;
  targetUrl: string;
  siteApplicationId: string | null;
  status: "confirmed" | "pending" | "failed";
  applicationId: string | null;
  userConfirmedAt: string | null;
  /** Set when the user said nothing was submitted; the status is then `failed`. */
  closedByUserAt?: string;
  createdAt: string;
}
