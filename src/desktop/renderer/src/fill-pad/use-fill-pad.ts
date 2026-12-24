import { nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from "vue";

import { DATE_STYLES, isDateStyle, type DateStyle } from "../../../../fill-pad/date-styles";
import type { FillPadView, FillPadWindowApi } from "../../../shared/types/fill-pad";
import { desktopErrorMessage } from "../chat/desktop-error-message";
import { translateFormat } from "../i18n/locale";

const STYLE_KEY = "coolto-pad-date";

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
  let turn = 0;

  async function load(): Promise<void> {
    const mine = ++turn;
    try {
      const next = await api.get();
      if (mine !== turn) return;
      const another = next.job?.jdId !== view.value?.job?.jdId;
      const first = !view.value;
      view.value = next;
      error.value = "";
      // A shown value may have changed since.
      shown.clear();
      if (!another) return;
      copied.clear();
      await nextTick();
      document.querySelector(".pad-scroll")?.scrollTo({ top: 0 });
      if (!first) targets()[0]?.focus({ preventScroll: true });
    } catch (cause) {
      if (mine === turn) error.value = desktopErrorMessage(cause);
    }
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
    if (!done) return void load();
    copied.add(id);
    say(translateFormat("已复制 {label}", { label }));
    step(button, 1);
  }

  async function reveal(id: string): Promise<void> {
    if (shown.delete(id)) return;
    const value = await attempt(() => api.reveal(id));
    if (value !== undefined) shown.set(id, value);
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
  onBeforeUnmount(() => { stop?.(); window.removeEventListener("focus", reload); });

  return { attempt, copied, copy, dateStyle, error, load, pickDateStyle, reveal, said, say, shown, step, view };
}

export type FillPad = ReturnType<typeof useFillPad>;
