import { inflateRawSync } from "node:zlib";

const DIRECTORY_ENTRY = Buffer.from("PK\u0001\u0002", "latin1");
const LOCAL_ENTRY = 0x04034b50;
const DEFLATED = 8;

export interface DocxPart { name: string; packed: Buffer; deflated: boolean }

/** The XML parts of a document, still packed. */
export function* docxParts(content: Buffer): Generator<DocxPart> {
  for (let at = content.indexOf(DIRECTORY_ENTRY); at >= 0; at = content.indexOf(DIRECTORY_ENTRY, at + 1)) {
    if (at + 46 > content.length) break;
    const name = content.toString("latin1", at + 46, at + 46 + content.readUInt16LE(at + 28));
    if (!/\.(?:xml|rels)$/iu.test(name)) continue;
    const local = content.readUInt32LE(at + 42);
    if (local + 30 > content.length || content.readUInt32LE(local) !== LOCAL_ENTRY) {
      throw new Error("A part of the document is not where its directory says");
    }
    const start = local + 30 + content.readUInt16LE(local + 26) + content.readUInt16LE(local + 28);
    yield {
      name, packed: content.subarray(start, start + content.readUInt32LE(at + 20)),
      deflated: content.readUInt16LE(at + 10) === DEFLATED,
    };
  }
}

/** The lines of all page headers or footers. Call only once the size of the parts was checked. */
export function docxTextPart(content: Buffer, kind: "header" | "footer"): string[] {
  const parts = [...docxParts(content)].filter(({ name }) => new RegExp(`^word/${kind}\\d*\\.xml$`, "u").test(name));
  return parts.flatMap(({ packed, deflated }) => {
    const xml = withoutFallback((deflated ? inflateRawSync(packed) : packed).toString("utf8"));
    return xml.split(/<\/w:p>/u).map((paragraph) => [...paragraph.matchAll(/<w:t(?:\s[^<>]*)?>([^<]*)<\/w:t>|<w:(tab|br|cr)(?:\s[^<>]*)?\/>/gu)]
      .map(([, text, mark]) => mark ? (mark === "tab" ? "\t" : " ") : entities(text ?? "")).join("").trim());
  }).filter(Boolean);
}

/** Drops the same text box again, meant for older versions of Word. */
function withoutFallback(xml: string): string {
  const [open, close] = ["<mc:Fallback>", "</mc:Fallback>"];
  let kept = "";
  for (let at = 0; ;) {
    const start = xml.indexOf(open, at);
    const end = start < 0 ? -1 : xml.indexOf(close, start);
    if (end < 0) return kept + xml.slice(at);
    kept += xml.slice(at, start);
    at = end + close.length;
  }
}

function entities(text: string): string {
  return text.replace(/&(?:lt|gt|quot|apos|#(\d+)|#x([\da-f]+));/giu, (entity: string, decimal?: string, hex?: string) => {
    const code = decimal ? Number(decimal) : hex ? Number.parseInt(hex, 16) : 0;
    if (code > 0 && code <= 0x10ffff) return String.fromCodePoint(code);
    return ({ "&lt;": "<", "&gt;": ">", "&quot;": "\"", "&apos;": "'" } as Record<string, string>)[entity.toLowerCase()] ?? entity;
  }).replaceAll("&amp;", "&");
}
