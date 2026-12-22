export interface PlacedText {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Text that runs across both columns (a page title, a footer) may cut a page into bands. */
const MAX_CROSSING_SHARE = 0.15;
const MIN_ROWS = 3;
const MIN_GUTTER = 8;
const LONG_LINE_SHARE = 0.28;
const BASELINE_TOLERANCE = 1.5;

/**
 * Blocks in reading order when an empty vertical strip separates two text columns, as in a
 * resume with a side column: left column, then right column, with full-width text in its own
 * place between them. Undefined when the page is not laid out that way. A date set at the right
 * margin or a label beside its text shares every baseline with its row, so it stays in the row.
 */
export function splitAtGutter<T extends PlacedText>(spans: readonly T[]): T[][] | undefined {
  const visible = spans.filter((span) => span.str.trim());
  const starts = [...new Set(visible.map((span) => Math.round(span.x)))].sort((a, b) => a - b);
  let best: { cut: number; crossing: number; rows: number } | undefined;
  for (const start of starts.slice(1)) {
    const cut = start - 1;
    const left = visible.filter((span) => span.x + span.width <= cut);
    const right = visible.filter((span) => span.x >= cut);
    const crossing = visible.length - left.length - right.length;
    if (crossing > visible.length * MAX_CROSSING_SHARE) continue;
    const leftRows = rowsOf(left);
    const rightRows = rowsOf(right);
    const rows = Math.min(leftRows.length, rightRows.length);
    if (rows < MIN_ROWS || start - Math.max(...left.map((span) => span.x + span.width)) < MIN_GUTTER) continue;
    if (!independent(leftRows, rightRows)) continue;
    if (!best || crossing < best.crossing || (crossing === best.crossing && rows > best.rows)) {
      best = { cut, crossing, rows };
    }
  }
  if (best) return bands(spans, best.cut);
  const level = levelColumns(visible, starts);
  return level === undefined ? undefined : bands(spans, level, MIN_GUTTER);
}

/**
 * Two equal columns that start at the same height have all their lines level, like the cells of a
 * row. Long lines on both sides tell them from dates and labels; what reaches into the strip, such
 * as a cell of a table above, keeps its whole row.
 */
function levelColumns(visible: readonly PlacedText[], starts: readonly number[]): number | undefined {
  const pageWidth = extent(visible);
  const allRows = rowsOf(visible).length;
  let best: { cut: number; crossing: number } | undefined;
  for (const start of starts.slice(1)) {
    const cut = start - 1;
    const left = visible.filter((span) => span.x + span.width <= start - MIN_GUTTER);
    const right = visible.filter((span) => span.x >= cut);
    const crossing = rowsOf(visible.filter((span) => span.x < cut && span.x + span.width > start - MIN_GUTTER)).length;
    if (crossing > allRows * MAX_CROSSING_SHARE || (best && crossing >= best.crossing)) continue;
    if (isText(left, pageWidth) && isText(right, pageWidth)) best = { cut, crossing };
  }
  return best?.cut;
}

/** Lines about as long as half a page: running text, never a date or a label. */
function isText(spans: readonly PlacedText[], pageWidth: number): boolean {
  const rows = rowsOf(spans);
  const long = rows.filter((y) =>
    extent(spans.filter((span) => Math.abs(span.y - y) <= BASELINE_TOLERANCE)) >= pageWidth * LONG_LINE_SHARE);
  return long.length >= MIN_ROWS;
}

function extent(spans: readonly PlacedText[]): number {
  if (!spans.length) return 0;
  return Math.max(...spans.map((span) => span.x + span.width)) - Math.min(...spans.map((span) => span.x));
}

/** Both sides hold lines of their own: a good part of each has no line at the same height opposite. */
function independent(left: readonly number[], right: readonly number[]): boolean {
  return ownRows(left, right) && ownRows(right, left);
}

/**
 * Dates at the right margin, or labels at the left one: one side only ever continues a row of
 * the other, which also has rows of its own. Splitting would part a date from its employer.
 */
export function belongsToRows(left: readonly PlacedText[], right: readonly PlacedText[]): boolean {
  const [leftRows, rightRows] = [rowsOf(left), rowsOf(right)];
  return ownRows(leftRows, rightRows) !== ownRows(rightRows, leftRows)
    && [[leftRows, rightRows], [rightRows, leftRows]].some(([rows, others]) =>
      rows!.every((y) => others!.some((other) => Math.abs(other - y) <= BASELINE_TOLERANCE)));
}

function ownRows(rows: readonly number[], others: readonly number[]): boolean {
  const own = rows.filter((y) => !others.some((other) => Math.abs(other - y) <= BASELINE_TOLERANCE));
  return own.length >= 2 && own.length >= rows.length * 0.4;
}

function rowsOf(spans: readonly PlacedText[]): number[] {
  const rows: number[] = [];
  for (const { y } of [...spans].sort((a, b) => b.y - a.y)) {
    if (!rows.length || rows.at(-1)! - y > BASELINE_TOLERANCE) rows.push(y);
  }
  return rows;
}

function bands<T extends PlacedText>(spans: readonly T[], cut: number, gutter = 1): T[][] {
  const crosses = (span: T) => Boolean(span.str.trim()) && span.x < cut && span.x + span.width > cut + 1 - gutter;
  const separators = rowsOf(spans.filter(crosses));
  const result: T[][] = [];
  let ceiling = Number.POSITIVE_INFINITY;
  for (const separator of [...separators, Number.NEGATIVE_INFINITY]) {
    const isRow = (span: T) => Math.abs(span.y - separator) <= BASELINE_TOLERANCE;
    const between = spans.filter((span) => span.y < ceiling && span.y > separator && !isRow(span));
    result.push(between.filter((span) => span.x < cut), between.filter((span) => span.x >= cut));
    result.push(spans.filter(isRow));
    ceiling = separator - BASELINE_TOLERANCE;
  }
  return result.filter((block) => block.length > 0);
}
