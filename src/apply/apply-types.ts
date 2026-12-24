/** The ways a person applies. What is sent, and where, differs; the last click is always theirs. */
export const APPLY_WAYS = ["web", "chat", "email", "referral", "offline"] as const;
export type ApplyWay = (typeof APPLY_WAYS)[number];

/** What a posting says about how to send a resume; null where it says nothing. */
export interface PostingDelivery {
  email: string | null;
  /** The wording it asks for in the subject of the mail, such as "姓名-学校-岗位". */
  mailSubject: string | null;
  /** The same for the name of the attached file. */
  attachmentName: string | null;
  /** The last day to apply, `YYYY-MM-DD`. */
  deadline: string | null;
}

/** What the user changed about it; the rest is still read from the posting, also after that was edited. */
export type DeliveryCorrections = Partial<PostingDelivery>;

/** The words of one way: the subject belongs to mail only. */
export interface ApplyWords {
  subject: string;
  body: string;
}

/** One experience or resume that a text was written from. */
export interface ApplySource {
  id: string;
  title: string;
}

export interface ApplyMessage {
  /** Null while the user has not changed it: the app's own words follow the job and the profile. */
  subject: string | null;
  body: string | null;
  /** `user` once a person changed it; a text of the app may be replaced, one of the user is not. */
  by: "user" | "model";
  sources: ApplySource[];
  /** Figures and names that stand in none of the sources: for the user to check before sending. */
  doubts: string[];
  updatedAt: string;
}

/** The resume that goes with one application: a saved one, or the user's own file. */
export interface ApplyResumeChoice {
  kind: "library" | "file";
  id: string;
}

/** Who referred the user and the code they gave, both as typed. */
export interface ApplyReferral {
  contact: string;
  code: string;
}

/** What the user has decided for one job so far. */
export interface ApplyDraft {
  jdId: string;
  way: ApplyWay | null;
  resume: ApplyResumeChoice | null;
  /** Missing while the user has not typed any; empty when they removed what was offered. */
  referral?: ApplyReferral;
  messages: Partial<Record<ApplyWay, ApplyMessage>>;
  updatedAt: string;
}

export function isApplyWay(value: unknown): value is ApplyWay {
  return APPLY_WAYS.includes(value as ApplyWay);
}

export function emptyApplyDraft(jdId: string): ApplyDraft {
  return { jdId, way: null, resume: null, messages: {}, updatedAt: new Date(0).toISOString() };
}
