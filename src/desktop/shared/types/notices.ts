import type { ApplicationOffer } from "../../../tracker/offer.js";
import type { InterviewType } from "../../../tracker/child-types.js";
import type { ApplicationStatus } from "../../../tracker/types.js";
import type { NewApplicationNames } from "../../../inbox-signals/mail-update-types.js";

/** The saved application a notice belongs to, or the names of one that is not recorded yet. */
export type NoticeTarget = { applicationId: string } | NewApplicationNames;

export interface NoticeCheckRequest {
  text: string;
  /** What the user picked or typed; left out, the notice itself tells. */
  target?: NoticeTarget;
  /** The saved interview the user picked, or "new" for one that is not recorded yet. */
  round?: string;
  /** The interview to call off beside the new arrangement, or "none"; left out, the only one that fits. */
  cancel?: string;
  /** The time the user typed for a notice that tells none. `at`: `YYYY-MM-DDTHH:mm`, empty until typed. */
  manual?: { as: NoticeManualKind; at: string };
}

/** What a typed time is: a talk, a test at a fixed time, or the last moment to do something. */
export type NoticeManualKind = "interview" | "test" | "due" | "booking";

export interface NoticeApplicationView {
  id: string;
  companyName: string;
  roleName: string;
  status: ApplicationStatus;
}

export type NoticeDoubtView = "kind" | "time" | "length" | "round" | "choose" | "old" | "sides" | "ampm" | "open";

/** One time the employer leaves to choose, on this computer's clock, `YYYY-MM-DDTHH:mm`. */
export interface NoticeSlotOption {
  at: string;
  /** Only when the message tells how long it takes. */
  minutes?: number;
  /** As the employer wrote it, when the message names a zone. */
  theirs?: string;
  /** When that can be two times: the offset this one takes, "UTC+2". */
  offset?: string;
  /** A saved interview at the same time or close to it. */
  clash?: { company: string; at: string; overlaps: boolean };
}

/** The message leaves the time to the user: times to pick from, a page to book on, or a move the other side asks for. */
export interface NoticeChooseView {
  kind: "times" | "window" | "zone" | "link" | "move";
  /** Of a move: the saved time, which stays until the user agrees; and the days asked for without a clock. */
  current?: string;
  days?: string[];
  options: NoticeSlotOption[];
  /** The spans the employer named, when the options are hours taken from them. */
  spans: { from: string; to: string }[];
  /** Times the message names as full or taken back. */
  off: string[];
  link?: string;
  /** The last moment to book: a clock of this computer, or a day. */
  due?: string;
  unreadable: boolean;
}

/** Offered when the words tell no time that can be trusted, but what the notice is about. */
export interface NoticeManualView { doubt: NoticeDoubtView; kinds: NoticeManualKind[]; as: NoticeManualKind }

/** The notice calls off an interview and arranges another; `value`: an id, "none", or "" while it is to be chosen. */
export interface NoticeCallOff {
  /** `only`: one fits and is ticked; `unsure`: several; `mismatch`: the time it names fits none. */
  why: "only" | "unsure" | "mismatch";
  value: string;
  options: { id: string; round: number; interviewType: InterviewType; at: string | null }[];
}

/** `doubt`: why this notice cannot be read on this computer. */
export type NoticeCheckView = {
  recognized: false;
  doubt: NoticeDoubtView;
  manual?: NoticeManualView & {
    applications: NoticeApplicationView[]; names: NewApplicationNames; target: NoticeTarget | null;
  };
  choose?: NoticeChooseView;
  callOff?: NoticeCallOff;
} | {
  recognized: true;
  /** The time shown is one the user types. */
  manual?: NoticeManualView;
  /** Every saved application, those the notice names first. */
  applications: NoticeApplicationView[];
  /** Company and role as the notice writes them; empty when it does not say. */
  names: NewApplicationNames;
  /** Null when several applications fit and the user has to choose. */
  target: NoticeTarget | null;
  /** What saving writes, in the words of the confirmation card. */
  update: { id: string; facts: { label: string; value: string }[]; warnings: string[] } | null;
  /** Of an offer notice: the terms to check and correct before saving, on top of what is stored. */
  offer?: { values: ApplicationOffer; periodUnknown: boolean };
  /** The saved interviews the notice may be about; the user says which one. */
  pick?: NoticeRoundPick;
  /** Why nothing can be saved for this application. */
  problem: string | null;
  /** Of a mail found in a mailbox: the application has all it says. */
  known?: boolean;
  choose?: NoticeChooseView;
  callOff?: NoticeCallOff;
};

export interface NoticeRoundOption {
  /** The id of a saved interview, or "new". */
  value: string;
  /** As the tracker shows it; null for "new". */
  round: number | null;
  interviewType: InterviewType | null;
  companyName: string;
  /** The saved time, as a clock in this computer's zone; null when none was saved. */
  from: string | null;
  /** What it becomes; null for a cancellation, or when the saved round tells no time. */
  to: string | null;
}

export interface NoticeRoundPick {
  why: "same_round" | "unsure" | "old_time" | "gone";
  canceled: boolean;
  /** Of a mail found in a mailbox: it arrived before the last change of one of these interviews. */
  older?: boolean;
  options: NoticeRoundOption[];
}

export interface NoticeSaveResult extends NewApplicationNames {
  applicationId: string;
  /** To take the save back with; left out when it wrote nothing that can be. */
  undoId?: string;
}

/** What was changed after a notice was saved, so that it can no longer be taken back. */
export type NoticeChangedPart = "status" | "application" | "interview" | "reminder" | "note" | "job" | "deleted";

export type NoticeUndoResult =
  /** The interviews that are gone again, that are back as before, and of those the ones that were called off. */
  | { status: "undone"; applicationId: string; removed: string[]; restored: string[]; revived: string[] }
  /** Something came after the save, so nothing was touched. */
  | { status: "changed"; applicationId: string; parts: NoticeChangedPart[] }
  /** Taken back already, or saved before the app was started again. */
  | { status: "gone" };
