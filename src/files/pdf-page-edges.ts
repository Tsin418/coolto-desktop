import type { PdfTextItemLike } from "./pdf-layout.js";

const EDGE_LINES = 3;
/** A footer is printed at the same height on every page, give or take this much. */
const SAME_HEIGHT = 2;

/**
 * A running header or footer is printed on every page. In the text it would stand between two
 * halves of a list, once for each page, so it is kept on the first page only; page numbers go.
 * Two pages may just as well end with the same fact ("本科"), so their last line counts as a footer
 * only when the text of both ends at the same height (`lowest`).
 */
export function withoutRunningEdges(pages: readonly string[], lowest: readonly number[] = []): string[] {
  const lines = pages.map((page) => page.split("\n"));
  const filled = lines.filter((page) => page.some((line) => line.trim()));
  if (filled.length < 2) return [...pages];
  const ends = lowest.filter((_, index) => pages[index]?.trim());
  const footed = ends.length > 0 && Math.max(...ends) - Math.min(...ends) <= SAME_HEIGHT;
  for (const at of [0, -1]) {
    for (let step = 0; step < EDGE_LINES; step += 1) {
      const edges = filled.map((page) => page.at(at)?.trim() ?? "");
      const numbered = edges.every((edge, index) => isPageNumber(edge, index + 1));
      if (!numbered && !(edges[0] && edges.every((edge) => edge === edges[0]))) break;
      if (!numbered && at < 0 && filled.length < 3 && !(footed && step === 0)) break;
      if (filled.some((page) => page.length < 2)) break;
      for (const page of numbered ? filled : filled.slice(1)) page.splice(at, 1);
      // The header that stays on page one hides nothing more behind it.
      if (!numbered) break;
    }
  }
  return lines.map((page) => page.join("\n"));
}

/** How far down the page its text goes. */
export function lowestText(items: readonly PdfTextItemLike[]): number {
  return items.reduce((lowest, { str, transform }) => {
    const y: unknown = Array.isArray(transform) ? transform[5] : undefined;
    return typeof str === "string" && str.trim() && typeof y === "number" ? Math.min(lowest, y) : lowest;
  }, Number.POSITIVE_INFINITY);
}

function isPageNumber(line: string, page: number): boolean {
  const numbers = line.match(/\d+/gu)?.map(Number) ?? [];
  return numbers[0] === page && numbers.length <= 2
    && /^(?:[-–—\s]*|第|page|p\.?)\s*\d+\s*页?\s*(?:(?:\/|／|of|，|,)\s*共?\s*\d+\s*页?)?[-–—\s]*$/iu.test(line);
}
