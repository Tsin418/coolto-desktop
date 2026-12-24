import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { app, BrowserWindow, screen } from "electron";

import { hostText } from "../host-language.js";
import { padBounds, PAD_SIZE, type PadBounds } from "./fill-pad-bounds.js";

export const FILL_PAD_CHANGED = "fill-pad:changed";
const SAVE_AFTER_MS = 400;

/** The one fill window: on top of every program, where the user last put it. */
export class FillPadWindow {
  #window: BrowserWindow | undefined;
  #timer: ReturnType<typeof setTimeout> | undefined;

  /** `closed`: what was read for the window goes with it. */
  public constructor(private readonly main: BrowserWindow, private readonly closed: () => void = () => undefined) {}

  public get isOpen(): boolean {
    return Boolean(this.#window && !this.#window.isDestroyed());
  }

  public owns(sender: unknown): boolean {
    return this.isOpen && sender === this.#window!.webContents;
  }

  public open(): void {
    if (this.isOpen) {
      const current = this.#window!;
      if (current.isMinimized()) current.restore();
      // Its screen may be gone or smaller by now.
      const at = current.getBounds();
      const seen = padBounds(at, this.#areas());
      if (Object.entries(seen).some(([side, value]) => at[side as keyof PadBounds] !== value)) current.setBounds(seen);
      current.show();
      current.focus();
      this.changed();
      return;
    }
    const mac = process.platform === "darwin";
    const bounds = padBounds(savedBounds(), this.#areas());
    const window = new BrowserWindow({
      ...bounds,
      minWidth: Math.min(PAD_SIZE.minWidth, bounds.width),
      minHeight: Math.min(PAD_SIZE.minHeight, bounds.height),
      show: false,
      alwaysOnTop: true,
      maximizable: false,
      fullscreenable: false,
      // macOS: a click from the browser copies at once instead of only bringing the window forward.
      acceptFirstMouse: true,
      title: hostText("填表小窗"),
      backgroundColor: "#fbfbfa",
      ...(mac ? { titleBarStyle: "hiddenInset" as const } : { frame: false }),
      webPreferences: {
        preload: join(__dirname, "../preload/fill-pad.cjs"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        devTools: !app.isPackaged,
      },
    });
    this.#window = window;
    window.setAlwaysOnTop(true, "floating");
    // On every desktop of macOS, also the one of a browser in full screen where the system allows it.
    if (mac) window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.on("will-navigate", (event) => event.preventDefault());
    window.webContents.on("will-redirect", (event) => event.preventDefault());
    // An empty window on top of everything, without a frame, could not be closed by hand.
    window.webContents.on("render-process-gone", () => this.#end(window));
    window.once("ready-to-show", () => window.show());
    const later = (): void => {
      clearTimeout(this.#timer);
      this.#timer = setTimeout(() => this.#save(), SAVE_AFTER_MS);
    };
    window.on("move", later);
    window.on("resize", later);
    window.on("close", () => this.#save());
    window.once("closed", () => this.#forget(window));
    const loaded = !app.isPackaged && process.env.ELECTRON_RENDERER_URL
      ? window.loadURL(`${process.env.ELECTRON_RENDERER_URL}/fill-pad.html`)
      : window.loadFile(join(__dirname, "../renderer/fill-pad.html"));
    void loaded.catch(() => this.#end(window));
  }

  public changed(): void {
    if (this.isOpen) this.#window!.webContents.send(FILL_PAD_CHANGED);
  }

  /** At once: data being cleared must not wait for a page, and the next click may open it again. */
  public close(): void {
    if (this.isOpen) this.#end(this.#window!);
  }

  #end(window: BrowserWindow): void {
    if (this.#window === window) this.#save();
    this.#forget(window);
    if (!window.isDestroyed()) window.destroy();
  }

  #forget(window: BrowserWindow): void {
    if (this.#window !== window) return;
    clearTimeout(this.#timer);
    this.#window = undefined;
    this.closed();
  }

  #areas(): PadBounds[] {
    const nearby = screen.getDisplayMatching(this.main.getBounds());
    return [nearby, ...screen.getAllDisplays().filter(({ id }) => id !== nearby.id)].map(({ workArea }) => workArea);
  }

  #save(): void {
    clearTimeout(this.#timer);
    if (!this.isOpen || this.#window!.isMinimized()) return;
    // A position that cannot be kept only means the default one next time.
    try { writeFileSync(boundsFile(), JSON.stringify(this.#window!.getBounds())); } catch { /* ignored */ }
  }
}

function boundsFile(): string {
  return join(app.getPath("userData"), "fill-pad.json");
}

function savedBounds(): Partial<PadBounds> | undefined {
  try {
    const raw = JSON.parse(readFileSync(boundsFile(), "utf8")) as Record<string, unknown>;
    return Object.fromEntries(Object.entries(raw).filter(([key, value]) =>
      ["x", "y", "width", "height"].includes(key) && Number.isFinite(value))) as Partial<PadBounds>;
  } catch {
    return undefined;
  }
}
