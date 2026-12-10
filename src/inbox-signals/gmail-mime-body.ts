import { charsetParameter, decodeHtmlBytes, decodeWith } from "../net/html-charset.js";
import { record } from "./mail-http.js";
import { boundedMailText, htmlToPlainText } from "./mail-text.js";

const MAX_DEPTH = 16;

interface BodyChunk {
  kind: "plain" | "html" | "nested";
  text: string;
}

export function readGmailHeaders(value: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  for (const item of Array.isArray(value) ? value : []) {
    const header = record(item, "Gmail header");
    if (typeof header.name === "string" && typeof header.value === "string") {
      result[header.name.toLowerCase()] = header.value;
    }
  }
  return result;
}

/**
 * Body text of a Gmail `format=full` payload. Attachments are skipped at any
 * depth; multipart/alternative keeps one rendition (text/plain first); other
 * multiparts join their inline text parts in order, so a body that Apple Mail
 * split around an attachment stays whole. HTML is used only without plain text.
 */
export function readGmailBody(payload: Record<string, unknown>): string {
  return boundedMailText(readPart(payload, 0)?.text ?? "");
}

function readPart(part: Record<string, unknown>, depth: number): BodyChunk | null {
  if (depth > MAX_DEPTH || isAttachment(part)) return null;
  const mime = mimeType(part);
  const children = Array.isArray(part.parts)
    ? part.parts.map((item) => record(item, "Gmail part")) : [];
  if (mime.startsWith("multipart/") || children.length > 0) {
    const chunks = children.flatMap((child) => readPart(child, depth + 1) ?? []);
    const text = mime === "multipart/alternative" ? pickAlternative(chunks) : joinInline(chunks);
    return text ? { kind: "nested", text } : null;
  }
  if (mime !== "text/plain" && mime !== "text/html") return null;
  const text = decodeBody(part, mime);
  return text ? { kind: mime === "text/html" ? "html" : "plain", text } : null;
}

function pickAlternative(chunks: BodyChunk[]): string {
  return (chunks.find((chunk) => chunk.kind === "plain")
    ?? chunks.find((chunk) => chunk.kind === "nested")
    ?? chunks[0])?.text ?? "";
}

function joinInline(chunks: BodyChunk[]): string {
  const preferred = chunks.filter((chunk) => chunk.kind !== "html");
  return (preferred.length > 0 ? preferred : chunks).map((chunk) => chunk.text).join("\n");
}

/** Gmail marks attachments with a filename or an attachmentId instead of inline data. */
function isAttachment(part: Record<string, unknown>): boolean {
  const body = record(part.body ?? {}, "Gmail body");
  if (typeof part.filename === "string" && part.filename.trim()) return true;
  if (typeof body.attachmentId === "string" && body.attachmentId) return true;
  const disposition = readGmailHeaders(part.headers)["content-disposition"] ?? "";
  return /^\s*attachment\b/iu.test(disposition);
}

/** RFC 2045: a part without a Content-Type is text/plain. */
function mimeType(part: Record<string, unknown>): string {
  return typeof part.mimeType === "string" && part.mimeType.trim()
    ? part.mimeType.trim().toLowerCase() : "text/plain";
}

/** Gmail returns part bytes in the part's own charset (often GB2312/GBK), not UTF-8. */
function decodeBody(part: Record<string, unknown>, mime: string): string {
  const body = record(part.body ?? {}, "Gmail body");
  if (typeof body.data !== "string") return "";
  const bytes = Buffer.from(body.data, "base64url");
  const contentType = readGmailHeaders(part.headers)["content-type"] ?? null;
  if (mime === "text/html") return htmlToPlainText(decodeHtmlBytes(bytes, contentType));
  return boundedMailText(decodeWith(charsetParameter(contentType), bytes));
}
