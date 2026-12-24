import type { DateStyle } from "../../../fill-pad/date-styles.js";
import type { ApplyResumeChoice, ApplyWay } from "./apply.js";

/** The small window that keeps what a form asks for beside the user's own browser. */
export interface FillPadItem {
  id: string;
  label: string;
  /** Absent while the item is covered: only copying and showing reach it. */
  value?: string;
  covered?: true;
  /** A date as stored; how it is written is chosen in the window. */
  date?: true;
}

export interface FillPadGroup { id: string; title: string; items: FillPadItem[] }

export type FillPadPage = "profile" | "experiences" | "answers";

export interface FillPadSection {
  id: string;
  title: string;
  groups: FillPadGroup[];
  /** What is not filled in, and where to fill it in. */
  missing?: { text: string; fields?: string[]; page: FillPadPage };
}

export interface FillPadAnswer extends FillPadItem { search: string }

export interface FillPadJob {
  jdId: string;
  title: string;
  company: string;
  way: ApplyWay;
  items: FillPadItem[];
  /** Parts of the text the user still has to write, and claims of a model to check: the panel's own warnings. */
  unfilled: string[];
  doubts: string[];
  /** The resume whose file can be copied. */
  resumeTitle: string | null;
  applications: number;
}

export interface FillPadRecorded { jdId: string; applicationId: string; name: string; undone: boolean }

export interface FillPadView {
  job?: FillPadJob;
  sections: FillPadSection[];
  answers: FillPadAnswer[];
  /** Answers kept for other sites only, which the list leaves out. */
  otherSiteAnswers: number;
  recorded?: FillPadRecorded;
}

/** Told to the main window, whose queue and notices follow. */
export interface FillPadRecordNotice { jdId: string; applicationId: string; name: string; undone?: true }

export type FillPadRecordResult =
  | { status: "recorded" }
  | { status: "company" }
  | { status: "repeated"; date: string | null };

/** What the fill window itself may ask for. */
export interface FillPadWindowApi {
  platform: string;
  get(): Promise<FillPadView>;
  copy(id: string, dateStyle: DateStyle): Promise<void>;
  reveal(id: string): Promise<string>;
  /** `shown` where the system cannot put a file on the clipboard. */
  copyResume(jdId: string): Promise<{ filename: string; shown: boolean }>;
  record(input: { jdId: string; again: boolean; company?: string }): Promise<FillPadRecordResult>;
  undo(): Promise<void>;
  showPage(page: FillPadPage): Promise<void>;
  close(): Promise<void>;
  onChanged(listener: () => void): () => void;
}

/** The job the apply panel stands at. */
export interface FillPadJobInput {
  jdId: string;
  way?: ApplyWay;
  resume?: ApplyResumeChoice;
  /** What the job before in a queue was applied to with. */
  carried?: { way?: ApplyWay; resume?: ApplyResumeChoice };
}

/** What the main window may ask for. */
export interface FillPadDesktopApi {
  open(job?: FillPadJobInput): Promise<void>;
  /** Keeps an open window on the job of the panel; does nothing while it is closed. */
  follow(job: FillPadJobInput): Promise<void>;
  close(): Promise<void>;
  onRecorded(listener: (record: FillPadRecordNotice) => void): () => void;
  onShowPage(listener: (page: FillPadPage) => void): () => void;
}
