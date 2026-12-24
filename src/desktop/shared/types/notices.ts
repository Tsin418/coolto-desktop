import type { ApplicationOffer } from "../../../tracker/offer.js";
import type { ApplicationStatus } from "../../../tracker/types.js";
import type { NewApplicationNames } from "../../../inbox-signals/mail-update-types.js";

/** The saved application a notice belongs to, or the names of one that is not recorded yet. */
export type NoticeTarget = { applicationId: string } | NewApplicationNames;

export interface NoticeCheckRequest {
  text: string;
  /** What the user picked or typed; left out, the notice itself tells. */
  target?: NoticeTarget;
}

export interface NoticeApplicationView {
  id: string;
  companyName: string;
  roleName: string;
  status: ApplicationStatus;
}

/** `doubt`: why only the Agent can read this notice. */
export type NoticeCheckView = {
  recognized: false;
  doubt: "kind" | "time" | "length" | "round";
} | {
  recognized: true;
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
  /** Why nothing can be saved for this application. */
  problem: string | null;
  /** Of a mail found in a mailbox: the application has all it says. */
  known?: boolean;
};

export interface NoticeSaveResult extends NewApplicationNames { applicationId: string }
