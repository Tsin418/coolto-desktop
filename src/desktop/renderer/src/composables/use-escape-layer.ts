import { nextTick, onBeforeUnmount, onMounted, watch } from "vue";

import { type ImeKeyboardEventLike, isImeComposing } from "../lib/ime-keyboard.js";

/** The slice of the page used here, without DOM lib types so Node tests can import this. */
interface Field { value?: string; textContent: string | null }
interface Dialog { querySelectorAll(selector: string): Iterable<Field> }
interface KeydownEvent extends ImeKeyboardEventLike {
  readonly key: string;
  readonly repeat: boolean;
  readonly defaultPrevented: boolean;
  preventDefault(): void;
}
type KeydownBinding = (
  type: "keydown" | "pointerdown" | "beforeinput",
  listener: (event: KeydownEvent) => void,
  capture?: boolean,
) => void;
interface Page {
  document: { querySelectorAll(selector: string): Iterable<Dialog> };
  window: { addEventListener: KeydownBinding; removeEventListener: KeydownBinding };
}
const page = globalThis as unknown as Page;

interface EscapeLayer {
  close: () => void;
  /** Set for modal dialogs: the dialog and what its fields held before the user touched it. */
  dialog?: { element: Dialog | undefined; fields?: string } | undefined;
}

/** Open layers, oldest first. Escape goes to the newest one only. */
const layers: EscapeLayer[] = [];

function topDialog(): Dialog | undefined {
  return [...page.document.querySelectorAll('[aria-modal="true"]')].at(-1);
}

function fieldsOf(dialog: Dialog | undefined): string {
  const fields = dialog?.querySelectorAll("input, textarea, .dialog-select-trigger") ?? [];
  return JSON.stringify([...fields].map((field) => field.value || field.textContent));
}

/**
 * A dialog may fill its fields itself some time after opening, such as the job it was opened
 * for. So its own state is read at the first click or key, before that changes anything.
 */
const TOUCHES = ["pointerdown", "keydown", "beforeinput"] as const;
function onTouch(event?: KeydownEvent): void {
  if (event?.key === "Escape") return;
  const element = topDialog();
  for (const { dialog } of layers) {
    if (dialog && dialog.element === element) dialog.fields ??= fieldsOf(element);
  }
}

function listen(on: boolean): void {
  const bind = on ? page.window.addEventListener : page.window.removeEventListener;
  bind.call(page.window, "keydown", onKeydown);
  for (const type of TOUCHES) bind.call(page.window, type, onTouch, true);
}

function onKeydown(event: KeydownEvent): void {
  // Not ours: cancelling an input-method candidate, a control that used the key itself,
  // or one long press walking through every layer.
  if (event.key !== "Escape" || isImeComposing(event)) return;
  if (event.defaultPrevented || event.repeat) return;
  // While a modal dialog is open only its own layer counts; settings or profile have none.
  const dialog = topDialog();
  const layer = layers.filter((item) => item.dialog?.element === dialog).at(-1);
  if (!layer) return;
  // Escape never throws away unsaved input; the dialog's own buttons do.
  const own = layer.dialog?.fields;
  if (own !== undefined && fieldsOf(layer.dialog?.element) !== own) return;
  event.preventDefault();
  layer.close();
}

/**
 * Closes a menu, panel or dialog with Escape while `open`, the innermost one first.
 * With `dialog`, the layer is an `aria-modal` dialog, and stays while it holds input.
 */
export function useEscapeLayer(
  open: () => boolean,
  close: () => void,
  options: { dialog?: boolean } = {},
): void {
  const layer: EscapeLayer = { close };

  function remove(): void {
    const index = layers.indexOf(layer);
    if (index < 0) return;
    layers.splice(index, 1);
    if (!layers.length) listen(false);
  }

  function update(): void {
    remove();
    if (!open()) return;
    // One tick later the dialog is on the page.
    if (options.dialog) void nextTick(() => { layer.dialog = { element: topDialog() }; });
    if (!layers.length) listen(true);
    layers.push(layer);
  }

  watch(open, update, { flush: "post" });
  onMounted(update);
  onBeforeUnmount(remove);
}
