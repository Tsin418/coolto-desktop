import { nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from "vue";

import { DATE_STYLES, isDateStyle, type DateStyle } from "../../../../fill-pad/date-styles";
import type { FillPadView, FillPadWindowApi } from "../../../shared/types/fill-pad";
import { desktopErrorMessage } from "../chat/desktop-error-message";
import { translateFormat } from "../i18n/locale";

const STYLE_KEY = "coolto-pad-date";
/** The window lies on top of everything, so a value shown once and forgotten is covered again. */
const COVER_AFTER_MS = 60_000;

/** What the window shows, what was copied from it, and where the keyboard goes next. */
export function useFillPad(api: FillPadWindowApi) {
  const view = shallowRef<FillPadView>();
  const error = ref("");
  /** Read out by a screen reader; the second copy of one item is said again. */
  const said = ref("");
  const copied = reactive(new Set<string>());
  const shown = reactive(new Map<string, string>());
  const kept = localStorage.getItem(STYLE_KEY);
  const dateStyle = ref<DateStyle>(isDateStyle(kept) ? kept : DATE_STYLES[0]);
  const covering = new Map<string, ReturnType<typeof setTimeout>>();
  let unread = false;
  let reading: Promise<void> | undefined;
  let again = false;

  /** An import writes many times in a row: one more read after the one under way takes in all of it. */
  function load(): Promise<void> {
    again = true;
    reading ??= (async () => {
      while (again) { again = false; await read(); }
      reading = undefined;
    })();
    return reading;
  }

  async function read(): Promise<void> {
    try {
      const next = await api.get();
      const another = !view.value || next.job?.jdId !== view.value.job?.jdId;
      view.value = next;
      // What a click could not do stays on the screen; only a failed read is over with this one.
      if (unread || another) error.value = "";
      unread = false;
      if (!another) { await showAgain(); return; }
      copied.clear();
      for (const id of [...shown.keys()]) cover(id);
      await nextTick();
      document.querySelector(".pad-scroll")?.scrollTo({ top: 0 });
      // From here Enter copies one thing after another.
      targets()[0]?.focus({ preventScroll: true });
    } catch (cause) {
      unread = true;
      error.value = desktopErrorMessage(cause);
    }
  }

  /** A shown value may have changed, or its answer may be gone. */
  async function showAgain(): Promise<void> {
    for (const id of [...shown.keys()]) {
      const value = await api.reveal(id).catch(() => undefined);
      if (value === undefined) cover(id);
      else if (shown.has(id)) shown.set(id, value);
    }
  }

  function cover(id: string): void {
    clearTimeout(covering.get(id));
    covering.delete(id);
    shown.delete(id);
  }

  const targets = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>("[data-pad-copy]")];

  function step(from: HTMLElement, by: number): void {
    const all = targets();
    const next = all[all.indexOf(from) + by];
    next?.focus();
    next?.scrollIntoView({ block: "nearest" });
  }

  function say(message: string): void {
    said.value = said.value === message ? `${message}\u00a0` : message;
  }

  async function attempt<T>(action: () => Promise<T>): Promise<T | undefined> {
    error.value = "";
    try { return await action(); }
    catch (cause) {
      error.value = desktopErrorMessage(cause);
      return undefined;
    }
  }

  async function copy(id: string, label: string, button: HTMLElement): Promise<void> {
    const done = await attempt(async () => { await api.copy(id, dateStyle.value); return true; });
    // What is shown is no longer there; the message stays beside what is there now.
    if (!done) return void load();
    copied.add(id);
    say(translateFormat("已复制 {label}", { label }));
    step(button, 1);
  }

  async function reveal(id: string): Promise<void> {
    if (shown.has(id)) return cover(id);
    const value = await attempt(() => api.reveal(id));
    if (value === undefined) return;
    shown.set(id, value);
    covering.set(id, setTimeout(() => cover(id), COVER_AFTER_MS));
  }

  function pickDateStyle(value: string): void {
    if (!isDateStyle(value)) return;
    dateStyle.value = value;
    localStorage.setItem(STYLE_KEY, value);
  }

  let stop: (() => void) | undefined;
  const reload = (): void => void load();
  onMounted(() => {
    stop = api.onChanged(reload);
    // Some texts are saved without telling; looking at the window reads them again.
    window.addEventListener("focus", reload);
    reload();
  });
  onBeforeUnmount(() => {
    stop?.();
    window.removeEventListener("focus", reload);
    for (const id of [...shown.keys()]) cover(id);
  });

  return { attempt, copied, copy, dateStyle, error, load, pickDateStyle, reveal, said, say, shown, step, view };
}

export type FillPad = ReturnType<typeof useFillPad>;
