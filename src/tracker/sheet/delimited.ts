/** Text copied from a spreadsheet, and the CSV files it saves. */

export const MAX_SHEET_ROWS = 2_000;
export const MAX_SHEET_COLUMNS = 40;

/** Rows of cells; blank rows are left out. A table of Markdown, as Notion may copy it, is read too. */
export function parseDelimited(text: string): string[][] {
  const source = text.replace(/^\uFEFF/u, "").replace(/\r\n?/gu, "\n");
  const rows = isMarkdownTable(source) ? markdownRows(source) : quotedRows(source, delimiterOf(source));
  return rows
    .map((row) => row.slice(0, MAX_SHEET_COLUMNS).map((cell) => cell.trim()))
    .filter((row) => row.some(Boolean));
}

function delimiterOf(text: string): string {
  // A quoted cell may hold tabs, commas and line breaks of its own.
  const lines = text.replace(/"[^"]*"/gu, "").split("\n").filter((line) => line.trim());
  const first = lines[0] ?? "";
  const tabbed = lines.filter((line) => line.includes("\t")).length;
  if (first.includes("\t") || tabbed * 2 > lines.length) return "\t";
  const count = (mark: string) => first.split(mark).length - 1;
  const [best] = [",", ";", "，"].sort((left, right) => count(right) - count(left));
  return count(best!) ? best! : "\t";
}

function quotedRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let at = 0;
  const end = (index: number) => index >= text.length || text[index] === delimiter || text[index] === "\n";
  while (at <= text.length) {
    let cell: string | undefined;
    if (text[at] === "\"") {
      const closed = quoted(text, at);
      // A quote that does not close a whole cell is just a character of it.
      if (closed && end(closed.next)) { cell = closed.value; at = closed.next; }
    }
    if (cell === undefined) {
      let stop = at;
      while (!end(stop)) stop += 1;
      cell = text.slice(at, stop);
      at = stop;
    }
    row.push(cell);
    if (text[at] !== delimiter) {
      rows.push(row);
      row = [];
      if (at >= text.length - (text.endsWith("\n") ? 1 : 0)) break;
    }
    at += 1;
  }
  return rows;
}

function quoted(text: string, start: number): { value: string; next: number } | undefined {
  let value = "";
  for (let at = start + 1; at < text.length; at += 1) {
    if (text[at] !== "\"") value += text[at];
    else if (text[at + 1] === "\"") { value += "\""; at += 1; }
    else return { value, next: at + 1 };
  }
  return undefined;
}

function isMarkdownTable(text: string): boolean {
  const lines = text.split("\n").filter((line) => line.trim());
  return lines.length > 1 && lines.every((line) => /^\s*\|.*\|\s*$/u.test(line));
}

function markdownRows(text: string): string[][] {
  return text.split("\n").filter((line) => line.trim() && !/^[\s|:-]+$/u.test(line))
    .map((line) => line.trim().slice(1, -1).split(/(?<!\\)\|/u).map((cell) => cell.replace(/\\\|/gu, "|")));
}

/** A spreadsheet runs a cell that begins like this as a formula. */
const RUNS = /^'*[=+\-@\t\r]/u;

export function guardCell(value: string): string {
  return RUNS.test(value) ? `'${value}` : value;
}

/** Takes off exactly what `guardCell` added. */
export function unguardCell(value: string): string {
  return value.startsWith("'") && RUNS.test(value.slice(1)) ? value.slice(1) : value;
}

export function toCsv(rows: ReadonlyArray<readonly string[]>): string {
  const cell = (value: string) => {
    const safe = guardCell(value);
    return /[",\n\r\t]|^\s|\s$/u.test(safe) ? `"${safe.replaceAll("\"", "\"\"")}"` : safe;
  };
  return rows.map((row) => row.map(cell).join(",")).join("\r\n") + "\r\n";
}

/** Half an emoji is left out rather than stored as a broken character. */
export function cut(value: string, most: number): string {
  return value.slice(0, most).replace(/[\uD800-\uDBFF]$/u, "");
}
