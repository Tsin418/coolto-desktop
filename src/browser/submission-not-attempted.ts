/**
 * The final submit control was certainly not clicked, so the site received nothing and the
 * user may be asked again. Anything less than certain must stay an ordinary error: it is
 * treated as "may have been submitted" and blocks another attempt.
 */
export class SubmissionNotAttemptedError extends Error {
  public constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "SubmissionNotAttemptedError";
  }
}
