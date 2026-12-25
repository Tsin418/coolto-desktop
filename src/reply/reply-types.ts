import type { InterviewType } from "../tracker/child-types.js";

export type ReplyKind =
  "confirm" | "times" | "ask" | "thanks" | "follow_up" | "accept" | "negotiate" | "extend" | "decline" | "withdraw";
export type ReplyLang = "zh" | "en";
/** A line for a chat app or a text message, or a whole mail. */
export type ReplyLength = "short" | "mail";
export type AskItem = "time" | "place" | "link" | "duration" | "format" | "interviewer";

export interface ReplyInterview {
  round: number;
  type: InterviewType;
  /** Epoch milliseconds; absent while no time is agreed. */
  start?: number;
  timeZone: string;
}

export interface ReplyTime { start: number; end: number }

/** Only what is saved or typed by the user; an empty text is left out of the reply, never filled in. */
export interface ReplyFacts {
  company: string;
  role: string;
  name: string;
  phone: string;
  /** Who the reply greets. */
  contact: string;
  interview?: ReplyInterview | undefined;
  /** When the application was sent, epoch milliseconds. */
  appliedAt?: number | undefined;
  /** Free times to propose, in `zone`. */
  slots: readonly ReplyTime[];
  zone: string;
  missing: readonly AskItem[];
  /** The user picked this time from several the employer offered. */
  picked?: boolean | undefined;
  /** The employer asked to move: the interview time is agreed to, or the set one is asked to stay. */
  moving?: "agree" | "keep" | undefined;
  /** Offer terms, only those the user wrote down and wants named; already worded for the language. */
  salary?: string | undefined;
  /** `YYYY-MM-DD` */
  startDate?: string | undefined;
  replyBy?: string | undefined;
  /** The pay the user hopes for, in their own words. */
  wanted?: string | undefined;
  /** The later day asked for. */
  extendTo?: string | undefined;
}

export interface ReplyText { subject: string; body: string }
