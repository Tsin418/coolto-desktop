/**
 * A page title for a message the app writes in the user's name. A title is the page's own text:
 * it must not end its quotation or put an address into what counts as the user's words.
 */
export function plainPageTitle(title: string): string {
  return title
    .replace(/[\p{L}\p{N}_-]+(?:[.。．｡][\p{L}\p{N}_-]+)+/gu, (name) => name.replace(/[.。．｡]/gu, " "))
    .replace(/[「」]/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
}
