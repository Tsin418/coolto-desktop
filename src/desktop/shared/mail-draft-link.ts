/** Windows and several mail programs cut or refuse longer links. */
const MAX_LINK = 1_900;
const FIELDS = new Set(["subject", "body"]);

/** Opens a new message in the user's mail program. The user checks the recipient and sends it. */
export function mailDraftLink(subject: string, body: string, to = ""): { url: string; withBody: boolean } {
  const start = `mailto:${encodeURIComponent(to).replace("%40", "@")}?subject=${encodeURIComponent(subject.slice(0, 150))}`;
  const full = `${start}&body=${encodeURIComponent(body.replace(/\r?\n/gu, "\r\n"))}`;
  return full.length <= MAX_LINK ? { url: full, withBody: true } : { url: start, withBody: false };
}

/** Only what `mailDraftLink` builds without a recipient: some mail programs take recipients or local files from a link. */
export function isMailDraftLink(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "mailto:" && url.pathname === "" && value.length <= MAX_LINK &&
      [...url.searchParams.keys()].every((key) => FIELDS.has(key));
  } catch { return false; }
}
