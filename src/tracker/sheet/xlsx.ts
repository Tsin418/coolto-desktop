/** The first sheet of an .xlsx file, as the text its cells show. */
import { MAX_SHEET_COLUMNS, MAX_SHEET_ROWS } from "./delimited.js";
import { openZip, SheetFileError, type ZipReader } from "./zip.js";

const MAX_UNPACKED = 20 * 1024 * 1024;
/** Number formats of Excel that show a date or a time. */
const DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58]);

export async function readXlsx(bytes: Uint8Array): Promise<string[][]> {
  const zip = openZip(bytes, MAX_UNPACKED);
  const sheet = await zip.text(await firstSheet(zip));
  const shared = zip.has("xl/sharedStrings.xml")
    ? elements(await zip.text("xl/sharedStrings.xml"), "si").map(({ body }) => textIn(body)) : [];
  const dates = zip.has("xl/styles.xml") ? dateStyles(await zip.text("xl/styles.xml")) : [];
  const rows: string[][] = [];
  for (const row of elements(sheet, "row")) {
    const cells: string[] = [];
    for (const { attributes, body } of elements(row.body, "c")) {
      const column = columnOf(attribute(attributes, "r")) ?? cells.length;
      if (column >= MAX_SHEET_COLUMNS) continue;
      const type = attribute(attributes, "t");
      const value = decodeXml(elements(body, "v")[0]?.body ?? "");
      cells[column] = (type === "s" ? shared[Number(value)] ?? ""
        : type === "inlineStr" ? textIn(body)
        : !type && value && dates[Number(attribute(attributes, "s"))] ? serialText(Number(value)) : value).trim();
    }
    const filled = Array.from(cells, (cell) => cell ?? "");
    if (filled.some(Boolean)) rows.push(filled);
    if (rows.length > MAX_SHEET_ROWS) break;
  }
  return rows;
}

async function firstSheet(zip: ZipReader): Promise<string> {
  if (!zip.has("xl/workbook.xml")) throw new SheetFileError("not a workbook");
  const sheet = elements(await zip.text("xl/workbook.xml"), "sheet")[0];
  const id = sheet && attribute(sheet.attributes, "r:id");
  if (id && zip.has("xl/_rels/workbook.xml.rels")) {
    const target = elements(await zip.text("xl/_rels/workbook.xml.rels"), "Relationship")
      .find(({ attributes }) => attribute(attributes, "Id") === id);
    const path = target && attribute(target.attributes, "Target");
    if (path) return path.startsWith("/") ? path.slice(1) : `xl/${path}`;
  }
  return "xl/worksheets/sheet1.xml";
}

/** Found by scanning, so that a hostile file cannot make a pattern run for ever. */
function elements(xml: string, name: string): Array<{ attributes: string; body: string }> {
  const found: Array<{ attributes: string; body: string }> = [];
  for (let at = xml.indexOf(`<${name}`); at >= 0; at = xml.indexOf(`<${name}`, at + 1)) {
    if (!/[\s/>]/u.test(xml[at + name.length + 1] ?? "")) continue;
    const open = xml.indexOf(">", at);
    if (open < 0) break;
    const empty = xml[open - 1] === "/";
    const close = empty ? open : xml.indexOf(`</${name}>`, open);
    if (close < 0) break;
    found.push({ attributes: xml.slice(at + name.length + 1, open), body: empty ? "" : xml.slice(open + 1, close) });
    at = close;
  }
  return found;
}

function attribute(attributes: string, name: string): string | undefined {
  const value = new RegExp(`(?:^|\\s)${name}="([^"]*)"`, "u").exec(attributes)?.[1];
  return value === undefined ? undefined : decodeXml(value);
}

/** Rich text is cut into runs; the reading of Japanese or Chinese characters is not part of it. */
function textIn(body: string): string {
  const read = elements(body, "rPh").reduce((rest, run) => rest.replace(run.body, ""), body);
  return elements(read, "t").map((part) => decodeXml(part.body)).join("");
}

function decodeXml(value: string): string {
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'" };
  return value.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|amp|lt|gt|quot|apos);/giu, (whole, code: string) => {
    if (code[0] !== "#") return named[code] ?? whole;
    const point = code[1] === "x" ? Number.parseInt(code.slice(2), 16) : Number(code.slice(1));
    return point <= 0x10ffff ? String.fromCodePoint(point) : whole;
  }).replaceAll("_x000D_", "");
}

function dateStyles(styles: string): boolean[] {
  const custom = new Set(elements(styles, "numFmt").filter(({ attributes }) => {
    const code = (attribute(attributes, "formatCode") ?? "").replace(/"[^"]*"|\[[^\]]*\]|\\./gu, "");
    return /[ydhm]/iu.test(code);
  }).map(({ attributes }) => Number(attribute(attributes, "numFmtId"))));
  return elements(elements(styles, "cellXfs")[0]?.body ?? "", "xf").map(({ attributes }) => {
    const format = Number(attribute(attributes, "numFmtId"));
    return DATE_FORMATS.has(format) || custom.has(format);
  });
}

/** Excel counts days from 1899-12-30, the time of day as a fraction. */
export function serialText(serial: number): string {
  if (!Number.isFinite(serial) || serial < 0 || serial > 2_958_465) return String(serial);
  const moment = new Date(Date.UTC(1899, 11, 30) + Math.round(serial * 1440) * 60_000).toISOString();
  const time = moment.slice(11, 16);
  if (serial < 1) return time;
  return time === "00:00" ? moment.slice(0, 10) : `${moment.slice(0, 10)} ${time}`;
}

function columnOf(reference: string | undefined): number | undefined {
  const letters = /^[A-Z]{1,3}/u.exec(reference ?? "")?.[0];
  return letters ? [...letters].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1 : undefined;
}
