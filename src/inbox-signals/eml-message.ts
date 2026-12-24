import { charsetParameter, decodeWith } from "../net/html-charset.js";

/** A mail file in the shape of a Gmail payload, so that both are read by the same code. */
export interface EmlPart extends Record<string, unknown> {
  mimeType: string;
  filename: string;
  headers: { name: string; value: string }[];
  body: { data?: string };
  parts?: EmlPart[];
}

const MAX_DEPTH = 12;
const MAX_PARTS = 200;
const TEXT_TYPE = /^(?:text\/(?:plain|html|calendar)|application\/ics)$/u;

/** `raw` holds one character per byte (latin1): parts have different charsets. */
export function parseEmlPart(raw: string, depth = 0, budget = { parts: MAX_PARTS }): EmlPart {
  budget.parts -= 1;
  const { headers, body } = splitHeaders(raw);
  const header = (name: string): string =>
    headers.find((item) => item.name.toLowerCase() === name)?.value ?? "";
  const contentType = header("content-type");
  const mimeType = /^\s*([\w.+-]+\/[\w.+-]+)/u.exec(contentType)?.[1]?.toLowerCase() ?? "text/plain";
  const part: EmlPart = {
    mimeType, headers, body: {},
    filename: parameter(header("content-disposition"), "filename") || parameter(contentType, "name"),
  };
  if (depth >= MAX_DEPTH) return part;
  const boundary = mimeType.startsWith("multipart/") ? parameter(contentType, "boundary") : "";
  if (boundary) {
    part.parts = splitMultipart(body, boundary, budget.parts)
      .map((child) => parseEmlPart(child, depth + 1, budget));
  } else if (mimeType === "message/rfc822") {
    part.parts = [parseEmlPart(transferDecoded(body, header("content-transfer-encoding")).toString("latin1"), depth + 1, budget)];
  } else if (TEXT_TYPE.test(mimeType) || /\.ics$/iu.test(part.filename)) { // often sent as octet-stream
    part.body.data = transferDecoded(body, header("content-transfer-encoding")).toString("base64url");
  }
  return part;
}

export function splitHeaders(raw: string): { headers: EmlPart["headers"]; body: string } {
  if (/^\r?\n/u.test(raw)) return { headers: [], body: raw.replace(/^\r?\n/u, "") };
  const end = /\r?\n\r?\n/u.exec(raw);
  const head = end ? raw.slice(0, end.index) : raw;
  const headers = head.replace(/\r?\n[ \t]+/gu, " ").split(/\r?\n/u).flatMap((line) => {
    const match = /^([!-9;-~]+):[ \t]*(.*)$/u.exec(line);
    return match ? [{ name: match[1]!, value: decodeMailHeader(match[2]!) }] : [];
  });
  return { headers, body: end ? raw.slice(end.index + end[0].length) : "" };
}

/** RFC 2047. Neighbouring words of one charset are joined first: a character can be cut in two. */
export function decodeMailHeader(value: string): string {
  const words = /=\?([\w.:-]{1,40})(?:\*[\w-]{1,20})?\?([bq])\?([^?\s]{0,4000})\?=/giu;
  let result = "";
  let from = 0;
  let pending: { charset: string; bytes: Buffer[] } | null = null;
  const flush = (): void => {
    if (pending) result += decodeWith(pending.charset, Buffer.concat(pending.bytes));
    pending = null;
  };
  for (const match of value.matchAll(words)) {
    const between = value.slice(from, match.index);
    const charset = match[1]!.toLowerCase();
    if (between.trim() || !pending || (pending as { charset: string }).charset !== charset) {
      flush();
      if (between.trim() || !from) result += rawText(between);
    }
    pending ??= { charset, bytes: [] };
    pending.bytes.push(match[2]!.toLowerCase() === "b"
      ? Buffer.from(match[3]!, "base64") : quotedPrintable(match[3]!.replace(/_/gu, " ")));
    from = match.index + match[0].length;
  }
  flush();
  return result + rawText(value.slice(from));
}

/** Header bytes nobody encoded: UTF-8 today, GBK in older Chinese programs. */
function rawText(value: string): string {
  if (!/[\u0080-\u00ff]/u.test(value)) return value;
  const bytes = Buffer.from(value, "latin1");
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { return decodeWith("gb18030", bytes); }
}

function splitMultipart(body: string, boundary: string, limit: number): string[] {
  const parts: string[] = [];
  const source = `\n${body}`;
  const marker = `\n--${boundary}`;
  let start = -1;
  for (let at = source.indexOf(marker); at >= 0; at = source.indexOf(marker, at + 1)) {
    const after = at + marker.length;
    const lineEnd = source.indexOf("\n", after);
    const rest = source.slice(after, lineEnd < 0 ? source.length : lineEnd).trimEnd();
    if (rest && rest !== "--") continue; // a longer boundary that starts the same
    if (start >= 0) parts.push(source.slice(start, at).replace(/\r$/u, ""));
    if (rest === "--" || lineEnd < 0 || parts.length >= limit) return parts;
    start = lineEnd + 1;
  }
  if (start >= 0) parts.push(source.slice(start)); // cut off: keep what is there
  return parts;
}

export function transferDecoded(body: string, encoding: string): Buffer {
  const name = encoding.trim().toLowerCase();
  if (name === "base64") return Buffer.from(body.replace(/[^A-Za-z0-9+/=]/gu, ""), "base64");
  if (name === "quoted-printable") return quotedPrintable(body.replace(/=[ \t]*\r?\n/gu, ""));
  return Buffer.from(body, "latin1");
}

function quotedPrintable(value: string): Buffer {
  return Buffer.from(value.replace(/=([\da-f]{2})/giu,
    (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16))), "latin1");
}

/** `name=value` or `name="value"` of a structured header; an RFC 2231 `name*=` counts as given. */
function parameter(header: string, name: string): string {
  if (name === "charset") return charsetParameter(header) ?? "";
  const match = new RegExp(`;\\s*${name}(?:\\*\\d*\\*?)?\\s*=\\s*(?:"([^"]*)"|([^;\\s]+))`, "iu").exec(header);
  return (match?.[1] ?? match?.[2] ?? "").trim();
}
