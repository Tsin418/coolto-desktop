import vm from "node:vm";

/** Just enough of a page to run the scripts the built-in browser injects. */
export interface MiniNode {
  tag: string;
  attrs?: Record<string, string>;
  /** Computed style. `width`, `height`, `left` and `top` are pixels; "::before" is that part's text. */
  style?: Record<string, string>;
  /** How far the element is scrolled; the places of its children are given as seen after that. */
  scrollTop?: number;
  value?: string;
  checked?: boolean;
  /** Listeners of the page, as a component library would add them. */
  on?: Record<string, (event: MiniEvent, element: MiniElement) => void>;
  children?: (MiniNode | string)[];
  /** What a web component draws inside itself. */
  shadow?: MiniNode[];
}

export class MiniEvent {
  public defaultPrevented = false;
  public target: MiniElement | null = null;
  public constructor(public readonly type: string, public readonly init: { bubbles?: boolean } = {}) {}
  preventDefault(): void { this.defaultPrevented = true; }
}

export class MiniElement {
  public readonly tagName: string;
  public readonly childNodes: (MiniElement | string)[] = [];
  public parentElement: MiniElement | null = null;
  public ownerDocument!: MiniDocument;
  public readonly shadowRoot: MiniShadowRoot | null;
  /** Set on the top elements of a web component. */
  public root: MiniShadowRoot | null = null;
  public value?: string;
  declare public checked?: boolean;
  public readonly isConnected = true;
  public readonly scrollTop: number;
  /** 8 for a comment, written as the tag "#comment"; a browser gives it no style. */
  declare public nodeType?: number;
  readonly #listeners: [string, (event: MiniEvent, element: MiniElement) => void][] = [];
  readonly #attrs: Map<string, string>;
  public constructor(node: MiniNode, private readonly styles: Record<string, string> = node.style ?? {}) {
    this.tagName = node.tag.toUpperCase();
    if (node.tag === "#comment") this.nodeType = 8;
    this.scrollTop = node.scrollTop ?? 0;
    this.shadowRoot = node.shadow ? new MiniShadowRoot(this, node.shadow.map((item) => new MiniElement(item))) : null;
    this.#attrs = new Map(Object.entries(node.attrs ?? {}));
    if (["INPUT", "TEXTAREA"].includes(this.tagName)) this.value = node.value ?? this.getAttribute("value") ?? "";
    if (["checkbox", "radio"].includes(this.type)) this.checked = node.checked === true;
    for (const [type, listener] of Object.entries(node.on ?? {})) this.addEventListener(type, listener);
    for (const child of node.children ?? []) {
      const item = typeof child === "string" ? child : new MiniElement(child);
      if (typeof item !== "string") item.parentElement = this;
      this.childNodes.push(item);
    }
  }
  get id(): string { return this.getAttribute("id") ?? ""; }
  get name(): string { return this.getAttribute("name") ?? ""; }
  get type(): string { return this.tagName === "INPUT" ? this.getAttribute("type") ?? "text" : ""; }
  get readOnly(): boolean { return this.hasAttribute("readonly"); }
  get isContentEditable(): boolean { return this.getAttribute("contenteditable") === "true"; }
  get innerText(): string {
    return this.childNodes.filter((child) => typeof child === "string" || child.styles.display !== "none")
      .map((child) => typeof child === "string" ? child : child.innerText).join(" ");
  }
  get textContent(): string { return this.innerText; }
  get children(): MiniElement[] {
    return this.childNodes.filter((child): child is MiniElement => typeof child !== "string");
  }
  getAttribute(name: string): string | null { return this.#attrs.get(name) ?? null; }
  setAttribute(name: string, value: string): void { this.#attrs.set(name, String(value)); }
  hasAttribute(name: string): boolean { return this.#attrs.has(name); }
  addEventListener(type: string, listener: (event: MiniEvent, element: MiniElement) => void): void {
    this.#listeners.push([type, listener]);
  }
  removeEventListener(type: string, listener: unknown): void {
    const at = this.#listeners.findIndex((entry) => entry[0] === type && entry[1] === listener);
    if (at >= 0) this.#listeners.splice(at, 1);
  }
  dispatchEvent(event: MiniEvent): boolean {
    event.target ??= this;
    for (const [type, listener] of [...this.#listeners]) if (type === event.type) listener(event, this);
    if (event.init.bubbles) this.parentElement?.dispatchEvent(event);
    return !event.defaultPrevented;
  }
  click(): void {
    const before = this.checked;
    if (this.checked !== undefined) this.checked = this.type === "radio" ? true : !this.checked;
    if (!this.dispatchEvent(new MiniEvent("click", { bubbles: true })) && before !== undefined) this.checked = before;
  }
  focus(): void { this.ownerDocument.activeElement = this; }
  blur(): void { this.ownerDocument.activeElement = null; }
  select(): void { /* the whole text is replaced anyway */ }
  contains(other: MiniElement): boolean {
    for (let at: MiniElement | null = other; at; at = at.parentElement) if (at === this) return true;
    return false;
  }
  matches(selector: string): boolean { return matches(this, selector); }
  get className(): string { return this.getAttribute("class") ?? ""; }
  get previousElementSibling(): MiniElement | null {
    const all = this.parentElement?.children ?? [];
    return all[all.indexOf(this) - 1] ?? null;
  }
  get nextElementSibling(): MiniElement | null {
    const all = this.parentElement?.children ?? [];
    return all[all.indexOf(this) + 1] ?? null;
  }
  get options(): MiniElement[] { return this.querySelectorAll("option"); }
  getBoundingClientRect() {
    const { width = 100, height = 20, left = 0, top = 0 } = this.styles;
    const [w, h, x, y] = [width, height, left, top].map(Number) as [number, number, number, number];
    return { width: w, height: h, left: x, top: y, right: x + w, bottom: y + h };
  }
  getClientRects() { return this.getBoundingClientRect().width > 0 ? [this.getBoundingClientRect()] : []; }
  getRootNode(): MiniDocument | MiniShadowRoot { return this.root ?? this.parentElement?.getRootNode() ?? this.ownerDocument; }
  get parentNode(): MiniElement | MiniShadowRoot | null { return this.root ?? this.parentElement; }
  assignedElements(): unknown[] { return this.assignedNodes().filter((node) => node instanceof MiniElement); }
  /** What the component's user put where this slot stands; only the unnamed slot. */
  assignedNodes(): unknown[] {
    const root = this.getRootNode();
    return this.tagName !== "SLOT" || !(root instanceof MiniShadowRoot) ? [] : root.host.childNodes
      .map((child) => typeof child === "string" ? { nodeType: 3, nodeValue: child } : child);
  }
  adopt(page: MiniDocument): void {
    this.ownerDocument = page;
    for (const item of [...this.children, ...this.shadowRoot?.childNodes ?? []]) item.adopt(page);
  }
  closest(selector: string): MiniElement | null {
    for (let at: MiniElement | null = this; at; at = at.parentElement) if (matches(at, selector)) return at;
    return null;
  }
  querySelectorAll(selector: string): MiniElement[] {
    return this.childNodes.flatMap((child) => typeof child === "string" ? [] :
      [...(matches(child, selector) ? [child] : []), ...child.querySelectorAll(selector)]);
  }
  querySelector(selector: string): MiniElement | null { return this.querySelectorAll(selector)[0] ?? null; }
  style(): Record<string, string> {
    // Only the cursor is inherited, as in a browser.
    const cursor = this.styles.cursor ?? this.parentElement?.style().cursor ?? "auto";
    return { position: "static", visibility: "visible", display: "block", ...this.styles, cursor };
  }
}

class MiniShadowRoot {
  public constructor(public readonly host: MiniElement, public readonly childNodes: MiniElement[]) {
    for (const child of childNodes) child.root = this;
  }
  querySelectorAll(selector: string): MiniElement[] {
    return this.childNodes.flatMap((child) => [...(child.matches(selector) ? [child] : []), ...child.querySelectorAll(selector)]);
  }
  querySelector(selector: string): MiniElement | null { return this.querySelectorAll(selector)[0] ?? null; }
  getElementById(id: string): MiniElement | null { return this.querySelectorAll("*").find((element) => element.id === id) ?? null; }
}

class MiniDocument {
  public readonly defaultView = {
    HTMLElement: MiniElement,
    getComputedStyle: (element: MiniElement, part?: string) => {
      if (element.nodeType === 8) throw new TypeError("parameter 1 is not of type 'Element'.");
      const style = element.style();
      return part ? { content: style[part] ?? "none" } : style;
    },
    Event: MiniEvent, FocusEvent: MiniEvent, MouseEvent: MiniEvent, PointerEvent: MiniEvent,
    KeyboardEvent: MiniEvent, InputEvent: MiniEvent,
    HTMLInputElement: MiniElement, HTMLTextAreaElement: MiniElement,
  };
  public activeElement: MiniElement | null = null;
  hasFocus(): boolean { return true; }
  /** Typing through the browser itself is not modelled: scripts fall back to setting the value. */
  execCommand(): boolean { return false; }
  public constructor(public readonly body: MiniElement) {
    body.adopt(this);
  }
  querySelectorAll(selector: string): MiniElement[] { return this.body.querySelectorAll(selector); }
  querySelector(selector: string): MiniElement | null { return this.body.querySelector(selector); }
  getElementById(id: string): MiniElement | null {
    return this.querySelectorAll("*").find((element) => element.id === id) ?? null;
  }
}

/** Comma separated `tag`, `tag[attr]`, `[attr="value"]`, `*` and `:not([attr="value"])`. */
function matches(element: MiniElement, selector: string): boolean {
  return selector.split(",").map((part) => part.trim()).some((part) => {
    const excluded = /:not\(\[([\w-]+)="([^"]*)"\]\)/u.exec(part);
    if (excluded && element.getAttribute(excluded[1]!) === excluded[2]) return false;
    const plain = part.replace(/:not\([^)]*\)/u, "");
    const tag = /^[\w-]+/u.exec(plain)?.[0];
    if (tag && tag.toUpperCase() !== element.tagName) return false;
    return [...plain.matchAll(/\[([\w-]+)(?:([*^]?)="([^"]*)"(?: (i))?)?\]/gu)].every(([, name, kind, value, anyCase]) => {
      if (value === undefined) return element.hasAttribute(name!);
      const actual = anyCase ? element.getAttribute(name!)?.toLowerCase() ?? null : element.getAttribute(name!);
      if (kind === "*") return !!actual?.includes(value);
      return kind === "^" ? !!actual?.startsWith(value) : actual === value;
    });
  });
}

export function miniPage(...children: MiniNode[]) {
  const document = new MiniDocument(new MiniElement({ tag: "body", children }));
  const run = <T>(script: string): T => {
    const result: unknown = vm.runInNewContext(script, {
      document, window: document.defaultView, CSS: { escape: (value: string) => value },
      Event: MiniEvent, setTimeout,
    });
    return (result instanceof Promise || typeof (result as { then?: unknown } | null)?.then === "function"
      ? result : JSON.parse(JSON.stringify(result ?? null))) as T;
  };
  return { document, run };
}
