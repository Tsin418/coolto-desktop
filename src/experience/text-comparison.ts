export interface ComparedText {
  /** `earlier` is only in the older text, `current` only in the one used now. */
  in: "both" | "earlier" | "current";
  text: string;
}

const MAX_CELLS = 4_000_000;

/** Two versions of a text side by side in one: sentences they share, and those only one has. */
export function compareTexts(earlier: string, current: string): ComparedText[] {
  const before = sentences(earlier);
  const after = sentences(current);
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start += 1;
  let end = 0;
  while (end < before.length - start && end < after.length - start
    && before[before.length - 1 - end] === after[after.length - 1 - end]) end += 1;
  return joined([
    ...before.slice(0, start).map((text) => ({ in: "both" as const, text })),
    ...changed(before.slice(start, before.length - end), after.slice(start, after.length - end)),
    ...before.slice(before.length - end).map((text) => ({ in: "both" as const, text })),
  ]);
}

function sentences(text: string): string[] {
  return text.match(/[^\n。！？；]*(?:[。！？；]+\n?|\n|$)/gu)?.filter(Boolean) ?? [];
}

/** Longest common subsequence; texts too long for that are shown as replaced as a whole. */
function changed(before: readonly string[], after: readonly string[]): ComparedText[] {
  const whole = [
    ...before.map((text) => ({ in: "earlier" as const, text })),
    ...after.map((text) => ({ in: "current" as const, text })),
  ];
  if (!before.length || !after.length || before.length * after.length > MAX_CELLS) return whole;
  const width = after.length + 1;
  const common = new Uint16Array((before.length + 1) * width);
  for (let i = before.length - 1; i >= 0; i -= 1) {
    for (let j = after.length - 1; j >= 0; j -= 1) {
      common[i * width + j] = before[i] === after[j]
        ? common[(i + 1) * width + j + 1]! + 1
        : Math.max(common[(i + 1) * width + j]!, common[i * width + j + 1]!);
    }
  }
  const parts: ComparedText[] = [];
  let i = 0;
  let j = 0;
  while (i < before.length || j < after.length) {
    if (i < before.length && j < after.length && before[i] === after[j]) {
      parts.push({ in: "both", text: before[i]! });
      i += 1;
      j += 1;
    } else if (j >= after.length
      || (i < before.length && common[(i + 1) * width + j]! >= common[i * width + j + 1]!)) {
      parts.push({ in: "earlier", text: before[i]! });
      i += 1;
    } else {
      parts.push({ in: "current", text: after[j]! });
      j += 1;
    }
  }
  return parts;
}

function joined(parts: readonly ComparedText[]): ComparedText[] {
  const result: ComparedText[] = [];
  for (const part of parts) {
    const last = result.at(-1);
    if (last?.in === part.in) last.text += part.text;
    else result.push({ ...part });
  }
  return result;
}
