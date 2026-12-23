export function boundedMailText(value: string, max = 20_000): string {
  return value.replace(/\u0000/gu, "").replace(/\r\n?/gu, "\n").trim().slice(0, max);
}

/** A signal needs a sender and a subject; a header can be missing, empty or only spaces. */
export function mailSender(value: unknown): string {
  return typeof value === "string" && value.trim() ? value : "unknown";
}

export function mailSubject(value: unknown): string {
  return typeof value === "string" && value.trim() ? value : "(no subject)";
}
