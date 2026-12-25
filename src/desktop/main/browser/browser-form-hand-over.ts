import type { FormIntent } from "../../../browser/form-instructions.js";
import type { ReviewOutcome } from "../../../browser/types.js";
import type { BrowserPageHandoffView } from "../../shared/types.js";
import type { SavedJobOfPage } from "./browser-current-job.js";
import type { LeftButtonView } from "./browser-left-buttons.js";
import type { BrowserPageFormsPorts } from "./browser-page-forms.js";
import type { BrowserQuickStart } from "./browser-quick-start.js";

export interface GoesOn { ticket?: string | undefined; button?: string; /** The user has to allow it on a card. */ asks?: boolean }

export interface HandOverContext {
  ports: BrowserPageFormsPorts;
  quick: BrowserQuickStart;
  tabId: string | undefined;
  jobOfPage(): Promise<{ page: BrowserPageHandoffView; job: SavedJobOfPage | undefined } | undefined>;
  /** The user stopped or began anew meanwhile. */
  stopped(): boolean;
  /** The bar speaks of the filling again. */
  loud(): void;
}

/** The request of a form goes to the chat, after this computer has filled what it knows. */
export async function handOverForm(
  context: HandOverContext, intent: FormIntent, { ticket: given, button, asks = false }: GoesOn,
): Promise<void> {
  const { ports, tabId } = context;
  const found = await context.jobOfPage();
  if (!found || context.stopped()) return;
  const { page, job } = found;
  const consent = ports.consent?.();
  if (given) consent?.about(job?.jdId);
  // A next page, and what follows a press on this one, is covered by the click only while it is the same job's.
  let ticket = given ?? (intent === "fill_form" || asks ? undefined : consent?.offerNext(job?.jdId));
  context.loud();
  let prefilled: number | undefined;
  // After a press on a button the assistant goes on where it was; a new page starts with what is known.
  if (ticket && intent !== "pressed") {
    const started = await context.quick.start(ticket, { jdId: job?.jdId, referralCode: job?.referral?.code });
    ports.changed();
    if (!started.chat || context.stopped()) return;
    ({ ticket, prefilled } = started);
  }
  // With a ticket nothing waits in the main window: the user stays on the form.
  ports.handOver({ ...page, intent, ...(tabId ? { tabId } : {}), ...(button ? { button } : {}), ...(ticket ? { ticket } : {}),
    ...(prefilled ? { prefilled } : {}), ...(job ? { job: {
      jdId: job.jdId, title: job.title, company: job.company, ...(job.resume ? { resumeTitle: job.resume.title } : {}),
      ...(job.referral ? { referral: job.referral } : {}),
    } } : {}) }, !ticket && (intent === "fill_form" || !ports.mayWrite()));
  ports.changed();
}

/** The buttons the user closed the notice about still wait on the page. */
export function withWaiting(outcome: ReviewOutcome, waited: LeftButtonView | undefined): ReviewOutcome {
  if (!waited) return outcome;
  const { count = 0, names = [] } = outcome.left ?? {};
  // A question that waits is in the list of the open ones already.
  const more = waited.answers ? [] : [waited.text || "按钮"];
  return { ...outcome, left: { count: count + more.length + waited.count - 1, names: [...names, ...more] } };
}
