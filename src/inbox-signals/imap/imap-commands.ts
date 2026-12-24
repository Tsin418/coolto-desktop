import { ImapError } from "./imap-error.js";

/** The commands a mailbox is read with. There is none here that changes, sends or deletes anything. */
const HEADER_FIELDS = "FROM SUBJECT DATE MESSAGE-ID LIST-UNSUBSCRIBE LIST-ID PRECEDENCE";
const LONGEST_COMMAND = 2_000;
const QUOTED = String.raw`"(?:[ !#-\[\]-~]|\\["\\])+"`;
const UID = "[1-9]\\d{0,9}";
const PART = "\\d{1,3}(?:\\.\\d{1,3}){0,12}";

/** The whole of what may be written to a mail server, tested right before it is written. */
const READ_ONLY = new RegExp(`^A[1-9]\\d{0,5} (?:${[
  "CAPABILITY", "NOOP", "LOGOUT", "EXAMINE INBOX",
  String.raw`ID \("name" "Coolto" "version" "[\d.]{1,20}" "vendor" "Coolto"\)`,
  `LOGIN ${QUOTED} ${QUOTED}`,
  `UID SEARCH (?:ALL|SINCE [1-3]?\\d-[A-Z][a-z]{2}-\\d{4}|UID ${UID}:\\*)`,
  `UID FETCH ${UID}(?:,${UID}){0,49} \\(UID INTERNALDATE RFC822\\.SIZE BODY\\.PEEK\\[HEADER\\.FIELDS \\(${HEADER_FIELDS}\\)\\]\\)`,
  `UID FETCH ${UID} \\(UID (?:BODYSTRUCTURE|BODY\\.PEEK\\[(?:${PART})?\\]<0\\.\\d{1,7}>)\\)`,
].join("|")})$`, "u");

/** Throws for anything but one whole read-only command: no second line can hide in an address or a code. */
export function assertReadOnlyCommand(line: string): void {
  if (line.length > LONGEST_COMMAND || /[\r\n\0]/u.test(line) || !READ_ONLY.test(line)) throw new ImapError("unexpected");
}

/** Mail servers may show this in the list of signed-in programs; NetEase asks for it. */
export function identify(version: string): string {
  return `ID ("name" "Coolto" "version" "${/^[\d.]{1,20}/u.exec(version)?.[0] ?? "0"}" "vendor" "Coolto")`;
}

export function login(user: string, code: string): string {
  return `LOGIN ${quoted(user)} ${quoted(code)}`;
}

/** Whether a mail server can be sent this as an address or a code at all. */
export function canBeSent(value: string): boolean {
  return value.length > 0 && value.length <= 256 && /^[ -~]+$/u.test(value);
}

/** The day counts, without its time, on the clock of the server. */
export function searchSince(time: number): string {
  const [, day, month, year] = new Date(time).toUTCString().split(" ");
  return `UID SEARCH SINCE ${Number(day)}-${month}-${year}`;
}

export const SEARCH_ALL = "UID SEARCH ALL";
export const searchFrom = (uid: number): string => `UID SEARCH UID ${uid}:*`;
/** `PEEK` leaves a mail unread. */
export const fetchHeaders = (uids: readonly number[]): string =>
  `UID FETCH ${uids.join(",")} (UID INTERNALDATE RFC822.SIZE BODY.PEEK[HEADER.FIELDS (${HEADER_FIELDS})])`;
export const fetchStructure = (uid: number): string => `UID FETCH ${uid} (UID BODYSTRUCTURE)`;
/** The first `bytes` of a mail, or of one part of it. */
export const fetchStart = (uid: number, bytes: number, part = ""): string =>
  `UID FETCH ${uid} (UID BODY.PEEK[${part}]<0.${bytes}>)`;

function quoted(value: string): string {
  if (!canBeSent(value)) throw new ImapError("rejected");
  return `"${value.replace(/["\\]/gu, "\\$&")}"`;
}
