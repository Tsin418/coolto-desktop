/** Addresses in somebody else's text are broken up, so that they do not count as named by the user. */
export function withoutAddresses(text: string): string {
  return text.replace(/(?<![\p{L}\p{N}_-])[\p{L}\p{N}_-]+(?:[.。．｡][\p{L}\p{N}_-]+)+/gu, (name) =>
    /^\d+\.\d+\p{Script=Han}*$/u.test(name) ? name : name.replace(/[.。．｡]/gu, " "));
}

/**
 * The title of a page, or the name of a job, company or file, for a message the app writes in the
 * user's name. It is the page's own text: it must not end its quotation or name an address.
 */
export function plainPageTitle(title: string): string {
  return withoutAddresses(title)
    .replace(/[「」“”]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}
