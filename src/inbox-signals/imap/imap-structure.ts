import type { ImapValue } from "./imap-values.js";

/** Where an invitation stands in a mail, and how its bytes are written. */
export interface CalendarPart { path: string; encoding: string; charset: string }

/**
 * The first calendar part of a `BODYSTRUCTURE`. It often follows attachments, too far back to be in the
 * first piece of the mail that is read.
 */
export function calendarPart(structure: ImapValue | undefined, path = ""): CalendarPart | null {
  if (!Array.isArray(structure)) return null;
  if (Array.isArray(structure[0])) {
    // The parts come first, then the kind of the multipart and its parameters.
    const children = structure.slice(0, structure.findIndex((item) => !Array.isArray(item)) >>> 0);
    for (const [index, child] of children.entries()) {
      const found = calendarPart(child, path ? `${path}.${index + 1}` : String(index + 1));
      if (found) return found;
    }
    return null;
  }
  const type = `${word(structure[0])}/${word(structure[1])}`.toLowerCase();
  const names = [parameters(structure[2]).name, ...structure.slice(8).map(fileName)];
  if (!["text/calendar", "application/ics"].includes(type) && !names.some((name) => /\.ics$/iu.test(name ?? ""))) return null;
  return {
    path: path || "1", encoding: word(structure[5]).toLowerCase(),
    charset: /^[\w.:-]{1,40}$/u.exec(parameters(structure[2]).charset ?? "")?.[0] ?? "utf-8",
  };
}

/** `("ATTACHMENT" ("FILENAME" "invite.ics"))` */
function fileName(value: ImapValue): string | undefined {
  return Array.isArray(value) ? parameters(value[1]).filename : undefined;
}

function parameters(value: ImapValue | undefined): Record<string, string | undefined> {
  if (!Array.isArray(value)) return {};
  return Object.fromEntries(value.flatMap((item, index) =>
    index % 2 === 0 ? [[word(item).toLowerCase(), word(value[index + 1])]] : []));
}

function word(value: ImapValue | undefined): string {
  return typeof value === "string" ? value : Buffer.isBuffer(value) ? value.toString("latin1") : "";
}
