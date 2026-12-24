/** Several job links pasted at once, one or more to a line, each perhaps with a few words. */

export const MAX_PASTED_LINKS = 30;
/** A line with more text than this beside its link is part of a posting, not a list of links. */
const MAX_WORDS_BESIDE = 60;
const LINK = /https?:\/\/[^\s<>"'，。；、）】》]+|(?<![\w@.\/-])(?:www\.)[a-z0-9-]+(?:\.[a-z0-9-]+)+[^\s<>"'，。；、）】》]*/giu;

/** Empty unless the text is a list of two links or more. */
export function pastedLinks(text: string): string[] {
  const lines = text.split(/\n/u).map((line) => line.trim()).filter(Boolean);
  const links = new Set<string>();
  for (const line of lines) {
    const found = line.match(LINK);
    if (!found || line.replace(LINK, "").trim().length > MAX_WORDS_BESIDE) return [];
    for (const link of found) {
      const address = link.replace(/[.,;:!?)\]]+$/u, "");
      links.add(/^https?:/iu.test(address) ? address : `https://${address}`);
    }
  }
  return links.size > 1 ? [...links] : [];
}
