/** Why a mailbox could not be read, in terms the user can do something about. */
export type ImapProblem =
  /** The server refused the address or the code. */
  | "rejected"
  /** The server wants an authorization code instead of the password of the mailbox. */
  | "code_needed"
  | "imap_off"
  /** NetEase refuses programs it does not know, or a sign-in it finds odd. */
  | "unsafe"
  | "limited"
  | "busy"
  | "network"
  | "certificate"
  /** The mailbox cannot be opened read-only, so it is not opened at all. */
  | "not_read_only"
  /** More data than one answer may have. */
  | "too_large"
  | "unexpected";

/** Trying again with the same code would only get the mailbox locked. */
const NEEDS_THE_USER: ReadonlySet<ImapProblem> = new Set(["rejected", "code_needed", "imap_off", "unsafe", "not_read_only"]);

export function needsTheUser(problem: ImapProblem): boolean {
  return NEEDS_THE_USER.has(problem);
}

/** Never holds what the server wrote: a server can repeat the command, and with it the code. */
export class ImapError extends Error {
  public constructor(readonly problem: ImapProblem) {
    super(`imap: ${problem}`);
  }
}

const CAUSES: readonly [ImapProblem, RegExp][] = [
  ["unsafe", /unsafe login/iu],
  ["code_needed", /authori[sz](?:ed|ation) (?:code|password)|app(?:lication)?[- ](?:specific )?password|授权码|授权密码|专用密码|安全密码/iu],
  ["imap_off", /not enabled for imap|imap\W.{0,20}(?:disabled|not (?:enabled|open))|service is (?:not open|disabled|closed)|(?:enable|open|turn on) (?:the )?imap/iu],
  ["limited", /\[LIMIT\]|too many|frequen(?:cy|tly)|rate limit|try again later/iu],
  ["busy", /\[(?:UNAVAILABLE|SERVERBUG|INUSE)\]|system is busy|temporar(?:y|ily)/iu],
];

const WRONG_CODE = /\[AUTH(?:ENTICATION|ORIZATION)FAILED\]|(?:password|credentials?) (?:\S+ )?(?:error|incorrect|invalid|wrong)|(?:incorrect|invalid|wrong) (?:\S+ )?(?:password|credentials?)|密码错误|密码不正确|授权码错误/iu;

/**
 * What a refusal means. An answer that lists every possible reason says no more than "refused", and one
 * that names a wrong code beside "try again later" must not lead to trying the same code again.
 */
export function refusal(text: string, otherwise: ImapProblem): ImapProblem {
  const found = CAUSES.filter(([, pattern]) => pattern.test(text)).map(([problem]) => problem);
  const passing = found.every((problem) => !needsTheUser(problem));
  if (passing ? WRONG_CODE.test(text) : found.length > 1) return "rejected";
  return found[0] ?? otherwise;
}

const NETWORK = new Set([
  "ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ECONNRESET", "EHOSTUNREACH", "ENETUNREACH", "ENETDOWN", "ETIMEDOUT",
  "EPIPE", "ECONNABORTED", "EADDRNOTAVAIL", "ERR_STREAM_PREMATURE_CLOSE", "ERR_STREAM_DESTROYED", "ERR_SOCKET_CLOSED",
]);
const CERTIFICATE = /^(?:CERT_|UNABLE_TO_|DEPTH_ZERO_|SELF_SIGNED_|ERR_TLS_CERT|HOSTNAME_MISMATCH|INVALID_CA|PATH_LENGTH)/u;

/** The problem behind an error of the network or of the encrypted connection. */
export function connectionError(cause: unknown): ImapError {
  if (cause instanceof ImapError) return cause;
  const code = cause && typeof cause === "object" ? String((cause as { code?: unknown }).code ?? "") : "";
  if (CERTIFICATE.test(code)) return new ImapError("certificate");
  // Several addresses of one server were tried.
  if (cause instanceof AggregateError && !code) return connectionError(cause.errors[0]);
  return new ImapError(NETWORK.has(code) || cause instanceof AggregateError ? "network" : "unexpected");
}
