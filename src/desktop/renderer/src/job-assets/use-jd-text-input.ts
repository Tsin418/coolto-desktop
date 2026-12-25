/** What goes into the description box of the job form, and where the cursor waits afterwards. */
import { nextTick, onMounted, ref, type Ref } from "vue";

import { desktopApi } from "../lib/desktop-api";
import { repeatsSeed, seedFromText, type JdSeed } from "../paste-job/paste-seed";
import { emptyJdForm, fillFromText, type JdFormField, type JdFormModel } from "./jd-form";
import type { useJdSource } from "./use-jd-source";

interface Focusable { focus(): void }

export function useJdTextInput(options: {
  form: Ref<JdFormModel>;
  typed: Set<JdFormField>;
  source: ReturnType<typeof useJdSource>;
  /** Set for a saved job being edited: its fields are the user's and nothing is read again. */
  editing: boolean;
  seed: JdSeed | undefined;
  pictures: Ref<{ take(files: Iterable<File> | undefined): boolean } | null | undefined>;
  textInput: Ref<Focusable | null | undefined>;
  titleInput: Ref<Focusable | null | undefined>;
  companyInput: Ref<Focusable | null | undefined>;
  saveButton: Ref<Focusable | null | undefined>;
  /** Holds the list of several jobs with its own save button. */
  help: Ref<Focusable | null | undefined>;
}) {
  const { form, typed, source, editing, pictures } = options;
  /** The whole page, while only the job taken out of it is in the box. */
  const original = ref<string>();
  const closed = ref<string>();

  /** Names a page gave, which give way to the next page; what the user typed does not. */
  const fromPage = new Set<JdFormField>();

  function apply(seed: JdSeed): void {
    source.forget();
    for (const field of fromPage) typed.delete(field);
    fromPage.clear();
    original.value = seed.original;
    closed.value = seed.closed;
    const next: JdFormModel = { ...emptyJdForm(), rawText: seed.rawText, ...seed.fields };
    for (const field of typed) if (field !== "rawText") next[field] = form.value[field];
    // What the page reader left empty stays empty until the user fills it.
    for (const field of Object.keys(seed.fields ?? {}) as JdFormField[]) {
      if (!typed.has(field)) fromPage.add(field);
      typed.add(field);
    }
    form.value = fillFromText(next, typed);
  }

  function typedIn(field: JdFormField): void {
    fromPage.delete(field);
  }

  async function focusNext(): Promise<void> {
    await nextTick();
    if (!form.value.rawText.trim()) options.textInput.value?.focus();
    else if (source.choices.value.length && source.chosen.value === undefined) options.help.value?.focus();
    else if (!form.value.title.trim()) options.titleInput.value?.focus();
    else if (!form.value.company.trim()) options.companyInput.value?.focus();
    else options.saveButton.value?.focus();
  }

  /** The button that was pressed is gone or disabled afterwards, so the cursor goes on to what is next. */
  async function fillFrom(action: Promise<void> | void): Promise<void> {
    await action;
    await nextTick();
    if (source.choices.value.length && source.chosen.value === undefined) return;
    if (form.value.rawText.trim()) await focusNext();
  }

  /** After a whole posting is pasted, the cursor waits in the first name the text did not state. */
  async function onPaste(event: ClipboardEvent): Promise<void> {
    const pasted = event.clipboardData?.getData("text/plain") ?? "";
    // A copied table or document carries a picture of itself beside its text; the text is what was meant.
    if (!editing && !pasted.trim() && pictures.value?.take(event.clipboardData?.files)) {
      event.preventDefault();
      return;
    }
    const box = event.target as HTMLTextAreaElement;
    if (editing || box.selectionStart !== 0 || box.selectionEnd !== box.value.length) return;
    source.forget();
    original.value = undefined;
    closed.value = undefined;
    // The browser still puts the text in; a whole page is then replaced by the job on it.
    const seed = await seedFromText(pasted, async (text) => desktopApi.jobAssets.pastedSource(text)).catch(() => undefined);
    await nextTick();
    if (seed?.fields && form.value.rawText.trim() === pasted.replace(/\r\n?/gu, "\n").trim()) apply(seed);
    if (!form.value.rawText.trim()) return;
    if (seed?.read && source.link.value) return fillFrom(source.read(source.link.value));
    await nextTick();
    if (source.choices.value.length) options.help.value?.focus();
    else if (!form.value.title.trim()) options.titleInput.value?.focus();
    else if (!form.value.company.trim()) options.companyInput.value?.focus();
  }

  function onRepeat(event: ClipboardEvent): void {
    if (!(event.target instanceof HTMLInputElement)) return;
    if (repeatsSeed(options.seed, event.clipboardData?.getData("text/plain") ?? "")) event.preventDefault();
  }

  function onDrop(event: DragEvent): void {
    if (!editing && pictures.value?.take(event.dataTransfer?.files)) event.preventDefault();
  }

  function useOriginal(): void {
    if (original.value) form.value = { ...form.value, rawText: original.value.slice(0, 50_000) };
    original.value = undefined;
    options.textInput.value?.focus();
  }

  if (options.seed) apply(options.seed);
  onMounted(() => {
    const seed = options.seed;
    if (!seed) return;
    if (seed.pictures) pictures.value?.take(seed.pictures);
    if (seed.read && source.link.value) void fillFrom(source.read(source.link.value));
    else void focusNext();
  });

  return { original, closed, typedIn, fillFrom, onPaste, onRepeat, onDrop, useOriginal };
}
