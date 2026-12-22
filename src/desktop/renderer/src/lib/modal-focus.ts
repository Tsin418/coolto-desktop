/** The slice of the page used here, without DOM lib types so Node tests can import this. */
export interface FocusNode {
  readonly isConnected: boolean;
  tabIndex: number;
  contains(other: unknown): boolean;
  focus(options?: { preventScroll?: boolean }): void;
  getClientRects(): ArrayLike<unknown>;
  hasAttribute(name: string): boolean;
  querySelector(selector: string): unknown;
  querySelectorAll(selector: string): Iterable<unknown>;
  dispatchEvent(event: unknown): boolean;
}
interface KeyEvent {
  readonly key: string;
  readonly shiftKey: boolean;
  readonly target: unknown;
  readonly defaultPrevented: boolean;
  preventDefault(): void;
  stopImmediatePropagation(): void;
}
export interface FocusPage {
  body: unknown;
  active(): unknown;
  modals(): FocusNode[];
  onFocus(listener: (target: FocusNode) => void): void;
  onKeydown(listener: (event: KeyEvent) => void, capture: boolean): void;
  /** Calls back after elements were added or removed. */
  onChange(listener: () => void): void;
  copyKey(event: KeyEvent): unknown;
}

const FOCUSABLE = "button:not(:disabled), input:not(:disabled), textarea:not(:disabled), " +
  "select:not(:disabled), a[href], [tabindex]:not([tabindex='-1'])";
const REMEMBERED = 50;

/**
 * Keeps the keyboard where the user is. A new dialog takes the focus, Tab stays inside it,
 * and when the focused element goes away (a closed dialog, menu or panel) the focus returns
 * to the control used before it. A dialog that sets its own focus is left alone.
 */
export function keepFocus(page: FocusPage): void {
  /** Focused elements, the latest last. */
  let history: FocusNode[] = [];
  let known = new Set<FocusNode>(page.modals());

  const shown = (node: FocusNode): boolean =>
    node.isConnected && node.getClientRects().length > 0;
  const lost = (): boolean => !page.active() || page.active() === page.body;
  const focusables = (modal: FocusNode): FocusNode[] =>
    ([...modal.querySelectorAll(FOCUSABLE)] as FocusNode[]).filter(shown);

  function enter(modal: FocusNode): void {
    if (!modal.hasAttribute("tabindex")) modal.tabIndex = -1;
    ((modal.querySelector("[autofocus]") as FocusNode | null) ?? modal).focus();
  }

  function restore(): void {
    const modal = page.modals().at(-1);
    history = history.filter((node) => node.isConnected);
    const target = history.filter((node) => shown(node) && (!modal || modal.contains(node))).at(-1);
    if (target) target.focus({ preventScroll: true });
    else if (modal) enter(modal);
  }

  page.onFocus((target) => {
    history = [...history.filter((node) => node !== target), target].slice(-REMEMBERED);
  });
  page.onChange(() => {
    const modals = page.modals();
    const added = modals.filter((modal) => !known.has(modal)).at(-1);
    known = new Set(modals);
    if (added && !added.contains(page.active())) enter(added);
    else if (lost() && history.length && !history.at(-1)!.isConnected) restore();
  });
  // A focused button that gets disabled drops the focus, and the dialog no longer sees the keys.
  page.onKeydown((event) => {
    if (event.key !== "Escape" && event.key !== "Tab") return;
    const modal = page.modals().at(-1);
    if (!modal || !lost() || event.target !== page.body) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    restore();
    if (event.key === "Escape") modal.dispatchEvent(page.copyKey(event));
  }, true);
  page.onKeydown((event) => {
    const modal = page.modals().at(-1);
    if (event.key !== "Tab" || event.defaultPrevented || !modal?.contains(event.target)) return;
    const controls = focusables(modal);
    const edge = event.shiftKey ? controls[0] : controls.at(-1);
    if (event.target !== edge && !(event.shiftKey && event.target === modal)) return;
    event.preventDefault();
    (event.shiftKey ? controls.at(-1) : controls[0])?.focus();
  }, false);
}
