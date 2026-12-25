import { register } from "node:module";
import { pathToFileURL } from "node:url";

import { createRenderer, toRaw } from "vue";

/**
 * Loads real renderer components under node --test: the listed .vue files compile for
 * real, their other .vue children become stubs that record the props and listeners they
 * were given, and mounting uses a small in-memory tree so lifecycle hooks fire.
 */
export function registerSfc(real: string[]): void {
  register(new URL("./tracker-sfc-hooks.mjs", import.meta.url), { data: { real } });
}

export async function loadComponent(name: string, folder = "components"): Promise<any> {
  // desktop-api.ts reads the host bridge when it is first imported.
  ((globalThis as any).window ??= {}).coolto ??= {};
  const url = pathToFileURL(
    `${process.cwd()}/src/desktop/renderer/src/${folder}/${name}.vue`,
  ).href;
  return (await import(url)).default;
}

type Attrs = Record<string, any>;

const views = new WeakMap<object, Attrs>();

/** Props and listeners of every mounted stub of a child component, by camelCase name. */
export function stubs(name: string): Attrs[] {
  const mounted: Attrs[] = [...((globalThis as any).__trackerStubs?.[name] ?? [])];
  return mounted.map((attrs) => {
    const view = views.get(attrs) ?? new Proxy(attrs, {
      get: (target, key) => target[key as string] ??
        target[String(key).replace(/[A-Z]/gu, (letter) => `-${letter.toLowerCase()}`)],
    });
    views.set(attrs, view);
    return view;
  });
}

export function stub(name: string): Attrs {
  const value = stubs(name).at(-1);
  if (!value) throw new Error(`${name} is not mounted`);
  return value;
}

export class FakeNode {
  public parent: FakeNode | null = null;
  public children: FakeNode[] = [];
  public props: Record<string, any> = {};
  public style: Record<string, string> = {};
  public value = "";
  readonly #listeners = new Map<string, Array<(event: unknown) => void>>();
  public constructor(public readonly tag: string, public content = "") {}

  public addEventListener(name: string, listener: (event: unknown) => void): void {
    this.#listeners.set(name, [...this.#listeners.get(name) ?? [], listener]);
  }
  public removeEventListener(): void { /* listeners go away with the node */ }
  public getRootNode(): null { return null; }

  /** What a user does to a field: change its value, then fire `input`. */
  public type(value: string): void {
    this.value = value;
    for (const listener of this.#listeners.get("input") ?? []) listener({ target: this });
  }
  public find(match: (node: FakeNode) => boolean): FakeNode[] {
    return [...match(this) ? [this] : [], ...this.children.flatMap((child) => child.find(match))];
  }
  public byClass(name: string): FakeNode[] {
    return this.find((node) => String(node.props.class ?? "").split(" ").includes(name));
  }
  public byTag(tag: string): FakeNode[] { return this.find((node) => node.tag === tag); }
  public focused = 0;
  public focus(): void { this.focused += 1; }
  public getBoundingClientRect() { return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }; }
  public scrolled = 0;
  /** Vue hands out its template refs as read-only. */
  public scrollIntoView(): void { toRaw(this).scrolled += 1; }
  public contains(other: unknown): boolean { return this.find((node) => node === other).length > 0; }
  public get textContent(): string { return this.text; }
  public scrollTo(): void { /* nothing to see here */ }
  public querySelector(selector: string): FakeNode | null { return this.querySelectorAll(selector)[0] ?? null; }
  /** A comma list of `tag`, `.class`, `[attribute="value"]` and `tag[attribute=value]`, in document order. */
  public querySelectorAll(selector: string): FakeNode[] {
    const parts = selector.split(",").map((part) => part.trim());
    return this.children.flatMap((child) => child.find((node) => parts.some((part) => {
      const attribute = /^(\w*)\[([\w-]+)="?([\w-]+)"?\]$/u.exec(part);
      if (attribute) return (!attribute[1] || node.tag === attribute[1]) && String(node.props[attribute[2]!]) === attribute[3];
      return part.startsWith(".")
        ? String(node.props.class ?? "").split(" ").includes(part.slice(1)) : node.tag === part;
    })));
  }
  public get text(): string {
    return this.content + this.children.map((child) => child.text).join("");
  }
}

// v-model on a text field asks whether its element is the focused one of a document.
(globalThis as any).Document ??= class {};
(globalThis as any).ShadowRoot ??= class {};

const { createApp } = createRenderer<FakeNode, FakeNode>({
  createElement: (tag) => new FakeNode(tag),
  createText: (text) => new FakeNode("#text", text),
  createComment: () => new FakeNode("#comment"),
  insert(child, parent, anchor) {
    detach(child);
    child.parent = parent;
    const index = anchor ? parent.children.indexOf(anchor) : -1;
    parent.children.splice(index < 0 ? parent.children.length : index, 0, child);
  },
  remove: (child) => detach(child),
  setText: (node, text) => { node.content = text; },
  setElementText: (node, text) => { node.children = []; node.content = text; },
  parentNode: (node) => node.parent,
  nextSibling: (node) => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
  patchProp(node, key, _previous, next) { node.props[key] = next; },
});

function detach(node: FakeNode): void {
  const siblings = node.parent?.children;
  if (siblings) siblings.splice(siblings.indexOf(node), 1);
  node.parent = null;
}

export function mountSfc(component: any, props: Record<string, unknown> = {}) {
  // Enough of a page for components that listen for keys; fakePage() replaces it.
  const page = globalThis as any;
  page.document ??= { querySelectorAll: () => [] };
  page.window ??= {};
  page.window.addEventListener ??= () => undefined;
  page.window.removeEventListener ??= () => undefined;
  const app = createApp(component, props);
  const properties = app.config.globalProperties as Record<string, unknown>;
  properties.$t = (value: string) => value;
  properties.$tf = (value: string, params: Record<string, unknown>) =>
    value.replace(/\{(\w+)\}/gu, (_match, key: string) => String(params[key]));
  properties.$locale = () => "zh-CN";
  const root = new FakeNode("#root");
  app.mount(root);
  return { root, unmount: () => app.unmount() };
}

/** Stands in for the browser's key events and document queries over `root`. */
export function fakePage(root: () => FakeNode) {
  const listeners = new Set<(event: any) => void>();
  const touches = new Set<() => void>();
  (globalThis as any).document = {
    querySelectorAll: (selector: string) => root().querySelectorAll(selector),
  };
  return {
    listeners,
    window: {
      addEventListener: (name: string, listener: (event: any) => void) => {
        if (name === "keydown") listeners.add(listener);
        if (name === "pointerdown") touches.add(listener as () => void);
      },
      removeEventListener: (_name: string, listener: (event: any) => void) => {
        listeners.delete(listener);
        touches.delete(listener as () => void);
      },
    },
    /** The user clicks into the page, as before any typing or choosing. */
    touch(): void { for (const listener of [...touches]) listener(); },
    /** Escape as a browser sends it; true when something used it. */
    async escape(over: Record<string, unknown> = {}): Promise<boolean> {
      const event = {
        key: "Escape", keyCode: 27, isComposing: false, repeat: false, defaultPrevented: false,
        preventDefault() { event.defaultPrevented = true; }, ...over,
      };
      const before = event.defaultPrevented;
      for (const listener of [...listeners]) listener(event);
      await settle();
      return event.defaultPrevented && !before;
    },
  };
}

export async function settle(rounds = 5): Promise<void> {
  for (let index = 0; index < rounds; index += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

const CREATED = "2026-12-02T02:00:00.000Z";

export function applicationRecord(id: string, over: Record<string, unknown> = {}): any {
  return {
    id, jdId: "jd-1", resumeId: "res-1", companyName: id, roleName: "BE",
    jdTitleSnapshot: null, resumeTitleSnapshot: null, resumeContentHashSnapshot: null,
    deliveryMethod: "manual", targetUrl: null, appliedAt: CREATED, status: "interviewing",
    pendingConfirmation: false, source: "manual", dedupeKey: null, companyBusiness: null,
    roleSummary: null, companyCulture: null, rejectionReason: null, entityVersion: 1,
    createdAt: CREATED, updatedAt: CREATED, deletedAt: null, syncStatus: "pending", ...over,
  };
}

export function interviewRecord(id: string, over: Record<string, unknown> = {}): any {
  return {
    id, applicationId: "app-a", roundNumber: 1, interviewType: "video", scheduledAt: CREATED,
    timezone: "Asia/Shanghai", durationMinutes: 60, locationOrLink: null, interviewer: null,
    status: "scheduled", entityVersion: 1, createdAt: CREATED, updatedAt: CREATED,
    deletedAt: null, syncStatus: "pending", ...over,
  };
}

export function reminderRecord(id: string, over: Record<string, unknown> = {}): any {
  return {
    id, applicationId: "app-a", interviewRoundId: null, title: id, remindAt: CREATED,
    status: "scheduled", deliveredAt: null, entityVersion: 1, createdAt: CREATED,
    updatedAt: CREATED, deletedAt: null, syncStatus: "pending", ...over,
  };
}
