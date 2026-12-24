/** Reads named entries of a zip archive, never more than the given number of bytes in all. */

const END = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;

export class SheetFileError extends Error {}

export interface ZipReader {
  has(name: string): boolean;
  text(name: string): Promise<string>;
}

export function openZip(bytes: Uint8Array, budget: number): ZipReader {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (at: number) => view.getUint16(at, true);
  const u32 = (at: number) => view.getUint32(at, true);
  let end = bytes.length - 22;
  while (end >= 0 && u32(end) !== END) end -= 1;
  if (end < 0) throw new SheetFileError("not a zip");
  const entries = new Map<string, { method: number; packed: number; at: number }>();
  for (let at = u32(end + 16), left = u16(end + 10); left > 0; left -= 1) {
    if (at + 46 > bytes.length || u32(at) !== CENTRAL) throw new SheetFileError("broken zip");
    const nameEnd = at + 46 + u16(at + 28);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, nameEnd));
    entries.set(name, { method: u16(at + 10), packed: u32(at + 20), at: u32(at + 42) });
    at = nameEnd + u16(at + 30) + u16(at + 32);
  }
  let spent = 0;
  return {
    has: (name) => entries.has(name),
    async text(name) {
      const entry = entries.get(name);
      if (!entry || entry.at + 30 > bytes.length || u32(entry.at) !== LOCAL) throw new SheetFileError("missing part");
      const start = entry.at + 30 + u16(entry.at + 26) + u16(entry.at + 28);
      const data = bytes.slice(start, start + entry.packed);
      const output = entry.method === 0 ? data : entry.method === 8 ? await inflate(data, budget - spent) : undefined;
      if (!output || output.length > budget - spent) throw new SheetFileError("too large");
      spent += output.length;
      return new TextDecoder().decode(output);
    },
  };
}

/** Counted while it comes out: the sizes an archive states cannot be trusted. */
async function inflate(data: Uint8Array<ArrayBuffer>, limit: number): Promise<Uint8Array> {
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw new SheetFileError("too large");
    }
    parts.push(value);
  }
  const output = new Uint8Array(size);
  parts.reduce((at, part) => { output.set(part, at); return at + part.length; }, 0);
  return output;
}
