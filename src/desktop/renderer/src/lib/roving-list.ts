/** The slice of the page used here, without DOM lib types so Node tests can import this. */
interface Control {
  tabIndex: number;
  isContentEditable?: boolean;
  tagName: string;
  focus(): void;
  contains(other: unknown): boolean;
  closest(selector: string): unknown;
  getAttribute(name: string): string | null;
  getClientRects(): ArrayLike<unknown>;
  querySelectorAll(selector: string): Iterable<unknown>;
}
interface ListEvent {
  readonly type: string;
  readonly key?: string;
  readonly target: unknown;
  readonly defaultPrevented: boolean;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly altKey?: boolean;
  preventDefault(): void;
}
interface List extends Control {
  addEventListener(type: "keydown" | "focusin", listener: (event: ListEvent) => void): void;
}
interface State { items: string; current: Control | undefined }

const CONTROLS = "button, a[href], [tabindex]";
const MARKED = "[aria-current='true'], [aria-current='page'], [aria-pressed='true'], [aria-selected='true']";
const lists = new WeakMap<object, State>();

const shown = (node: Control): boolean => node.getClientRects().length > 0;
const itemsOf = (list: List, state: State): Control[] =>
  ([...list.querySelectorAll(state.items)] as Control[]).filter(shown);
/** What can be used in a row: the row itself, or the buttons in it. */
const controlsOf = (item: Control): Control[] => [
  ...(item.tagName === "BUTTON" || item.getAttribute("tabindex") !== null ? [item] : []),
  ...[...item.querySelectorAll(CONTROLS)] as Control[],
];

/** A popover or menu opened from a row has keys of its own. A list shown inside a popover has not. */
function inOwnLayer(list: List, control: Control, layers: string): boolean {
  const layer = control.closest(layers);
  return Boolean(layer) && list.contains(layer);
}

/** One row takes part in the Tab order: the one used last, else the chosen one, else the first. */
function refresh(list: List, state: State): void {
  const items = itemsOf(list, state);
  if (!state.current || !items.includes(state.current)) {
    state.current = items.find((item) =>
      item.getAttribute("aria-current") || controlsOf(item).some((control) =>
        [...list.querySelectorAll(MARKED)].includes(control))) ?? items[0];
  }
  for (const item of items) {
    for (const control of controlsOf(item)) {
      if (inOwnLayer(list, control, ".popover, [role='menu']")) continue;
      const next = item === state.current ? 0 : -1;
      if (control.tabIndex !== next) control.tabIndex = next;
    }
  }
}

function move(list: List, state: State, event: ListEvent): void {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
  const step = { ArrowDown: 1, ArrowUp: -1, Home: -Infinity, End: Infinity }[event.key ?? ""];
  const target = event.target as Control;
  if (!step || /^(INPUT|TEXTAREA|SELECT)$/u.test(target.tagName) || target.isContentEditable) return;
  if (inOwnLayer(list, target, ".popover, [role='menu'], [role='combobox']")) return;
  const items = itemsOf(list, state);
  const from = items.findIndex((item) => item.contains(target));
  if (from < 0) return;
  const next = items[Math.min(items.length - 1, Math.max(0, from + step))]!;
  // From the second button of a row to the second button of the next one.
  const column = controlsOf(items[from]!).indexOf(target);
  const controls = controlsOf(next);
  event.preventDefault();
  (controls[column] ?? controls[0])?.focus();
}

/**
 * `v-roving="'.row'"` on a list: Tab stops once at the list, the up and down arrows, Home and
 * End go through its rows. Without it a long list takes one Tab press per row to get past.
 */
export const vRoving = {
  mounted(element: unknown, binding: { value: string }): void {
    const list = element as List;
    if (typeof list.closest !== "function") return;
    const state: State = { items: binding.value, current: undefined };
    lists.set(list, state);
    list.addEventListener("keydown", (event) => move(list, state, event));
    list.addEventListener("focusin", (event) => {
      const item = itemsOf(list, state).find((row) => row.contains(event.target));
      if (!item || item === state.current) return;
      state.current = item;
      refresh(list, state);
    });
    refresh(list, state);
  },
  updated(element: unknown): void {
    const state = lists.get(element as object);
    if (state) refresh(element as List, state);
  },
};
