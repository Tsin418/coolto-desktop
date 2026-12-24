import { splitLongParagraph } from "./material-chunk-cut.js";

const MAX_CHUNK_CHARS = 6_000;

export interface ParsedMaterialChunk {
  id: string;
  index: number;
  label: string;
  text: string;
}

export function chunkMaterialText(label: string, text: string): ParsedMaterialChunk[] {
  const normalized = text.trim();
  if (!normalized) return [];
  return splitPart(label, normalized).map((chunk, index) => ({
    id: `chunk-${index + 1}`, index, ...chunk,
  }));
}

export function splitPart(label: string, text: string): Array<{ label: string; text: string }> {
  if (text.length <= MAX_CHUNK_CHARS) return [{ label, text }];
  const paragraphs = text.split(/\n{2,}/u).map((value) => value.trim()).filter(Boolean);
  const chunks: string[] = [];
  let current = "";
  for (const paragraph of paragraphs.length ? paragraphs : [text]) {
    if (paragraph.length > MAX_CHUNK_CHARS) {
      if (current) { chunks.push(current); current = ""; }
      chunks.push(...splitLongParagraph(paragraph, MAX_CHUNK_CHARS));
    } else if (!current || current.length + paragraph.length + 2 <= MAX_CHUNK_CHARS) {
      current = current ? `${current}\n\n${paragraph}` : paragraph;
    } else {
      chunks.push(current);
      current = paragraph;
    }
  }
  if (current) chunks.push(current);
  return chunks.map((chunk, index) => ({
    label: chunks.length === 1 ? label : `${label}（${index + 1}/${chunks.length}）`,
    text: chunk,
  }));
}
