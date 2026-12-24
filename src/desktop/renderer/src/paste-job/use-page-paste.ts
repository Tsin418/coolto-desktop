/**
 * Ctrl+V, or a link dragged over from a browser, on a page of jobs: nothing with its own use for
 * it is taken away from, so fields and open dialogs keep what is pasted or dropped on them. The
 * apply panel has no use for a job: while applying, the next one is copied in between.
 */
import { onBeforeUnmount, onMounted } from "vue";

import { desktopApi } from "../lib/desktop-api";
import { seedFromText, type JdSeed } from "./paste-seed";

const FIELD = "input, textarea, select, [contenteditable]:not([contenteditable='false'])";
const PICTURE = /^image\/(?:png|jpeg)$/u;

export function usePagePaste(open: (seed: JdSeed) => void): void {
  let reading = false;
  /** A link or picture of the app itself, dragged within the window, is not from a browser. */
  let ownDrag = false;

  const free = (target: EventTarget | null): boolean =>
    [...document.querySelectorAll('[aria-modal="true"]')].every((dialog) => dialog.matches(".apply-sheet"))
    && !(target instanceof Element && target.closest(FIELD));

  async function take(text: string): Promise<void> {
    if (reading) return;
    reading = true;
    try {
      const seed = await seedFromText(text, async (value) => desktopApi.jobAssets.pastedSource(value));
      // A dialog may have opened while the address was asked for.
      if (seed && free(null)) open(seed);
    } finally {
      reading = false;
    }
  }

  function paste(event: ClipboardEvent): void {
    if (event.defaultPrevented || !event.clipboardData || !free(event.target)) return;
    const text = event.clipboardData.getData("text/plain");
    if (text.trim()) {
      event.preventDefault();
      void take(text);
      return;
    }
    const pictures = [...event.clipboardData.files].filter((file) => PICTURE.test(file.type));
    if (!pictures.length) return;
    event.preventDefault();
    open({ rawText: "", pictures });
  }

  /** A link from a browser; files keep their own drop places. */
  const isLink = (event: DragEvent): boolean => !ownDrag && free(event.target)
    && Boolean(event.dataTransfer?.types.includes("text/uri-list")) && !event.dataTransfer!.types.includes("Files");

  function over(event: DragEvent): void {
    if (event.defaultPrevented || !isLink(event)) return;
    event.preventDefault();
    event.dataTransfer!.dropEffect = "copy";
  }

  function drop(event: DragEvent): void {
    if (event.defaultPrevented || !isLink(event)) return;
    event.preventDefault();
    const link = event.dataTransfer!.getData("text/uri-list").split(/\r?\n/u).find((line) => line && !line.startsWith("#"))?.trim();
    if (link && /^https?:\/\//iu.test(link) && link.length <= 4096) open({ rawText: link, read: true });
  }

  const started = (): void => { ownDrag = true; };
  const ended = (): void => { ownDrag = false; };
  const listeners = [["paste", paste], ["dragenter", over], ["dragover", over], ["drop", drop], ["dragstart", started], ["dragend", ended]] as const;

  onMounted(() => { for (const [type, listener] of listeners) window.addEventListener(type, listener as EventListener); });
  onBeforeUnmount(() => { for (const [type, listener] of listeners) window.removeEventListener(type, listener as EventListener); });
}
