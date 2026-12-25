import type { ApplicationCreateInput } from "../../../tracker/types.js";

/**
 * Sent to the main window by a click of the user in the browser window, never by a page.
 * `record-application`: the user says they submitted. It is recorded at once when nothing is missing,
 * else the form opens filled in with what is known.
 */
export type BrowserAppRequest =
  | { kind: "open-job"; jdId: string }
  | { kind: "record-application"; initial: Partial<ApplicationCreateInput> };

/**
 * What the bar below the toolbar says about an application form. `ready`: only the last button is left,
 * and it is the user's. `maybe_last`: the page does not say whether another one follows, so "next" may send
 * the form and is the user's too. `sent`: the page says that the application arrived; nothing is recorded by itself.
 * `press_by_hand`: the assistant does not press this button, and goes on by itself once the user has.
 * `other_form`: the open form may belong to another application, so nothing is filled until the user asks.
 * `other_site`: the form of this job stands on another site than the one of the click. `waiting`: filling starts
 * by itself once the user gets to the form from this page.
 */
export type BrowserFormNotice = "filling" | "continuing" | "press_by_hand" | "next_by_hand" | "maybe_last" | "ready" | "limit" | "sent"
  | "other_form" | "other_site" | "waiting" | "local_none";
export interface BrowserPageFormView {
  form: boolean;
  notice: BrowserFormNotice | null;
  /** The button the notice asks the user to press: what the page calls it, and where it stands. */
  next?: { text: string; place?: "top" | "middle" | "bottom" | "window"; /** No button but a question, and `text` is what it asks. */ answers?: boolean };
  /** With `press_by_hand`: how many further buttons and questions wait. */
  more?: number;
  /** The other site whose frame holds the application form; it can only be filled on its own. */
  embedded?: string;
  /** With `ready` and `local_none`: what is still the user's to do. */
  left?: { count: number; names: string[] };
  /** No model is connected, so only what the material says was filled in. */
  local?: boolean;
  /** Recording needs the name of the company, which the saved job lacks. */
  askCompany?: boolean;
}

export type BrowserFilledField = "company" | "sourceUrl" | "location" | "rawText";

/** What the browser window's toolbar shows about the page that is open in it. */
export interface BrowserPageJobView {
  title: string;
  company: string;
  /** The page named no company; it comes from jobs saved before. */
  companyFrom?: "saved";
  location: string;
  requirementLines: number;
  notice?: string;
  /** Set when this very job is in the library already. */
  saved?: {
    jdId: string;
    /** The page says more than what was saved. */
    completes: boolean;
    /** What the saved job lacks and this page says. */
    fills?: BrowserFilledField[];
  };
}
export interface BrowserListedJobView {
  url: string;
  title: string;
  company?: string;
  location?: string;
  /** What else the list says about it, on one line. */
  facts: string;
  saved: boolean;
}
export interface BrowserPageJobsView {
  /** Names this reading; saving refers to it, so a page that changed meanwhile is not mixed in. */
  readId: string;
  job?: BrowserPageJobView;
  jobs: BrowserListedJobView[];
}
export interface BrowserSaveJobInput {
  readId: string; title: string; company: string; location: string;
  /** Instead of saving: add only what the saved job lacks, or take that back. */
  fill?: "missing" | "undo";
}
export interface BrowserSaveJobResult {
  jdId: string; title: string;
  state: "saved" | "updated" | "known" | "filled" | "unfilled";
  filled?: BrowserFilledField[];
}
/** `card`: kept with what the list says, as the page of the job could not be read. */
export interface BrowserSaveJobsResult { items: Array<{ url: string; state: "saved" | "card" | "known" | "failed" }>; reason?: string }

export interface BrowserJobsShellApi {
  readPageJobs(): Promise<BrowserPageJobsView>;
  savePageJob(input: BrowserSaveJobInput): Promise<BrowserSaveJobResult>;
  /** `fresh`: false for the further jobs of one click, which the host then treats as one batch. */
  savePageJobs(input: { readId: string; urls: string[]; fresh?: boolean; again?: boolean }): Promise<BrowserSaveJobsResult>;
  /** Ends the pages being opened in the background for a list. */
  stopPageReads?(): Promise<void>;
  openJobInApp(jdId: string): void;
  /** Hands the form on the page to the chat, which asks for permission before it writes. */
  fillPageForm(): void;
  /** Opens the address of that frame in its own tab; the address is read by the app, not sent from here. */
  openEmbeddedForm(): void;
  /** Asks the main window to record it; `company` answers `askCompany`. */
  recordApplication(company?: string): void;
  dismissFormNotice(): void;
  /** Ends the filling at once; what was filled in is checked on the page. */
  stopFill(): void;
  /** Scrolls to the button that the notice asks for and frames it for a moment. Presses nothing. */
  showNextButton(): void;
  /** The user says that the button of the notice is dealt with: the chat goes on. */
  goOnAfterPress(): void;
}
