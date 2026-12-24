/**
 * The page a pasted text was copied from, as the browser noted it on the clipboard. Read only for
 * the text the user just pasted, and nothing but the address leaves here.
 */
import { jobAddressOfPage } from "../../../jd/page/job-address.js";

export interface PageClipboard {
  readText(): string;
  readBuffer(format: string): Uint8Array;
}

/** Above any text the app takes; a longer "paste" is not asked about. */
const MAX_TEXT = 2_000_000;
/** The notes of "HTML Format" stand before the page itself. */
const HEADER_BYTES = 8_192;

export function parsePastedText(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || value.length > MAX_TEXT) throw new Error("粘贴的内容无效");
  return value;
}

export function pastedSource(text: string, clipboard: PageClipboard, platform: NodeJS.Platform): string | null {
  // Another text on the clipboard by now came from another page.
  if (normalized(clipboard.readText()) !== normalized(text)) return null;
  const address = platform === "win32" ? fromHtmlFormat(clipboard.readBuffer("HTML Format"))
    : platform === "darwin" ? decode(clipboard.readBuffer("org.chromium.source-url")) : undefined;
  return address ? jobAddressOfPage(address) : null;
}

/** Only the lines above the first tag count: the page cannot write them. */
export function fromHtmlFormat(data: Uint8Array): string | undefined {
  const header = decode(data.subarray(0, HEADER_BYTES)).split("<", 1)[0]!;
  return header.startsWith("Version:") ? /^SourceURL:(\S+)[\r\n]/mu.exec(header)?.[1] : undefined;
}

function decode(data: Uint8Array): string {
  return new TextDecoder().decode(data).replace(/\0+$/u, "").trim();
}

function normalized(text: string): string {
  return text.replace(/\r\n?/gu, "\n").trim();
}
