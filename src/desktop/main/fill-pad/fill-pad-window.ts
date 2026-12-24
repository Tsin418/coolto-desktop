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

  public constructor(private readonly main: BrowserWindow) {}

  public get isOpen(): boolean {
    return Boolean(this.#window && !this.#window.isDestroyed());
  }

  public owns(sender: unknown): boolean {
    return this.isOpen && sender === this.#window!.webContents;
  }

  public open(): void {
    if (this.isOpen) {
      if (this.#window!.isMinimized()) this.#window!.restore();
      this.#window!.show();
      this.#window!.focus();
      this.changed();
      return;
    }
    const nearby = screen.getDisplayMatching(this.main.getBounds());
    const areas = [nearby, ...screen.getAllDisplays().filter(({ id }) => id !== nearby.id)].map(({ workArea }) => workArea);
    const mac = process.platform === "darwin";
    const window = new BrowserWindow({
      ...padBounds(savedBounds(), areas),
      minWidth: PAD_SIZE.minWidth,
      minHeight: PAD_SIZE.minHeight,
      show: false,
      alwaysOnTop: true,
      maximizable: false,
      fullscreenable: false,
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
    // Also above a browser that fills the screen.
    if (mac) window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.on("will-navigate", (event) => event.preventDefault());
    window.webContents.on("will-redirect", (event) => event.preventDefault());
    window.once("ready-to-show", () => window.show());
    const later = (): void => {
      clearTimeout(this.#timer);
      this.#timer = setTimeout(() => this.#save(), SAVE_AFTER_MS);
    };
    window.on("move", later);
    window.on("resize", later);
    window.on("close", () => this.#save());
    window.once("closed", () => {
      clearTimeout(this.#timer);
      if (this.#window === window) this.#window = undefined;
    });
    const loaded = !app.isPackaged && process.env.ELECTRON_RENDERER_URL
      ? window.loadURL(`${process.env.ELECTRON_RENDERER_URL}/fill-pad.html`)
      : window.loadFile(join(__dirname, "../renderer/fill-pad.html"));
    void loaded.catch(() => this.close());
  }

  public changed(): void {
    if (this.isOpen) this.#window!.webContents.send(FILL_PAD_CHANGED);
  }

  public close(): void {
    if (this.isOpen) this.#window!.close();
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
