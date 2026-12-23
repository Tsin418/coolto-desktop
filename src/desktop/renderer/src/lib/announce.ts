import { ref } from "vue";

/**
 * What a screen reader should say about something that changed on its own: an answer that is
 * finished, a saved form. The page holds one quiet region for it from the start, because a
 * region that is added together with its text is often not read.
 */
export const announcement = ref("");

let timer: ReturnType<typeof setTimeout> | undefined;

function later(action: () => void, delay: number): void {
  timer = setTimeout(action, delay);
  // Under Node this must not keep a finished test waiting.
  (timer as { unref?: () => void }).unref?.();
}

export function announce(text: string): void {
  if (timer) clearTimeout(timer);
  // The same sentence twice is only a change when the region was empty in between.
  announcement.value = "";
  later(() => {
    announcement.value = text;
    // Nobody should find an old message when reading through the page later.
    later(() => { announcement.value = ""; }, 8_000);
  }, 60);
}

const LONGEST_READ_ALOUD = 240;

/** An answer without its Markdown signs, or nothing when it is too long to be read out unasked. */
export function shortAnswer(markdown: string): string {
  const text = markdown
    .replace(/```[\s\S]*?(?:```|$)/gu, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/gu, "$1")
    .replace(/^\s*\|?[\s:|-]+\|[\s:|-]*$/gmu, " ")
    .replace(/^\s*(?:#{1,6}|>|[-*+]|\d+[.)])\s+/gmu, "")
    .replace(/[*_`~|]+/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
  return text.length <= LONGEST_READ_ALOUD ? text : "";
}
