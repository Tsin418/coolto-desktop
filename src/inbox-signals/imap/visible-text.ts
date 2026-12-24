/** Characters nobody sees; some of them turn the text around them, so that a time reads backwards. */
const UNSEEN = /(?![\n\t])[\p{Cc}\p{Cf}]/gu;
const LONGEST_SUBJECT = 500;
const LONGEST_SENDER = 300;
const ADDRESS = /<([^<>\s]{3,254})>\s*$/u;

/** The text of a mail as it can be read on the screen. */
export function visibleText(value: string): string {
  return value.replace(UNSEEN, "");
}

/** A subject can be megabytes long, and is compared with every company of the tracker. */
export function visibleSubject(value: string): string {
  return oneLine(value.slice(0, LONGEST_SUBJECT * 10)).slice(0, LONGEST_SUBJECT);
}

/** `Name <address>`; however long the name is, the address behind it stays. */
export function visibleSender(value: string): string {
  const line = oneLine(value);
  return line.length <= LONGEST_SENDER ? line
    : `${line.slice(0, LONGEST_SENDER / 3)}… ${ADDRESS.exec(line.slice(-LONGEST_SENDER))?.[0].trim() ?? ""}`.trimEnd();
}

/** The address a mail came from. Its name can be anything; empty when there is no address. */
export function senderAddress(sender: string): string {
  return ADDRESS.exec(sender)?.[1] ?? /^\s*([^<>\s]+@[^<>\s]+)\s*$/u.exec(sender)?.[1] ?? "";
}

function oneLine(value: string): string {
  return visibleText(value.replace(/\s+/gu, " ")).trim();
}
