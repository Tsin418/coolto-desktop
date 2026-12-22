/**
 * Rejects generated text that repeats a fragment of >= minWindow characters
 * (default 8). The writer sometimes stutters on long bullets; duplication
 * would look broken in the final resume, so it is treated as a rewrite-worthy
 * failure. Cross-bullet comparisons use a longer window (12): bullets written
 * by the same model naturally share short closing phrases, and only longer
 * shared wording signals a near-duplicate. The numbers are for Chinese: ten Latin letters are one
 * word, so a purely English fragment has to be twice as long, unless it follows itself at once.
 */
export function findRepeatedFragment(
  text: string,
  minWindow = 10,
): string | null {
  const chars = [...text];
  const longest = Math.max(minWindow, 16);
  for (let window = longest * 2; window >= minWindow; window -= 1) {
    const seen = new Set<string>();
    for (let index = 0; index + window <= chars.length; index += 1) {
      const fragment = chars.slice(index, index + window).join("");
      const ascii = /^[\x00-\x7F]+$/u.test(fragment);
      if (ascii ? !isWholeWords(chars, index, window) : window > longest) continue;
      if (ascii && window < minWindow * 2) {
        if (chars.slice(index + window, index + window * 2).join("") === fragment) return fragment;
        continue;
      }
      if (seen.has(fragment)) return fragment;
      seen.add(fragment);
    }
  }
  return null;
}

function isWholeWords(chars: string[], index: number, window: number): boolean {
  const startsInsideWord = index > 0 && /[A-Za-z0-9]/u.test(chars[index - 1]!) &&
    /[A-Za-z0-9]/u.test(chars[index]!);
  const end = index + window;
  const endsInsideWord = end < chars.length && /[A-Za-z0-9]/u.test(chars[end - 1]!) &&
    /[A-Za-z0-9]/u.test(chars[end]!);
  return !startsInsideWord && !endsInsideWord;
}

/**
 * Removes verbatim evidence source quotes from a bullet text. Used before
 * cross-bullet repetition checks so two bullets citing different ranges of
 * the same experience never count the shared source sentence as duplicated
 * model wording.
 */
export function stripEvidenceQuotes(
  text: string,
  excerpts: readonly { sourceQuote: string }[],
): string {
  let stripped = text;
  for (const excerpt of excerpts) {
    stripped = stripped.split(excerpt.sourceQuote).join("");
  }
  return stripped;
}

/**
 * 只检查"本次修改的文本"与其他文本之间的碰撞：changedText 中的片段出现在任一
 * otherText 里才返回（即本次操作会制造重复）。其他文本之间既有的重复不阻塞本
 * 操作——否则模型永远无法用后续操作修复它们：修哪条都会被同一个无关理由拒绝，
 * 形成永久死锁（真实日志：bl-0 尾行修复被 bl-4 里既有的重复短语拒绝）。
 */
export function findNewCrossBulletRepeat(
  changedText: string,
  otherTexts: readonly string[],
  minWindow = 20,
): string | null {
  if ([...changedText].length < minWindow) return null;
  for (const other of otherTexts) {
    const found = findRepeatedFragment(`${changedText}\n${other}`, minWindow);
    if (found && changedText.includes(found)) return found;
  }
  return null;
}
