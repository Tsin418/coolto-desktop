import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";

import {
  Menu,
  Tray,
  app,
  nativeImage,
  type BrowserWindow,
  type NativeImage,
} from "electron";

import {
  parseDesktopShellPrefs,
  type DesktopShellPrefs,
} from "./desktop-shell-prefs.js";
import { resetQuitFlush } from "./quit-flush.js";
import { TRAY_ICON_PNG_1X, TRAY_ICON_PNG_2X } from "./tray-icon-data.js";
import { signalQuitCancelled } from "./window-close-quit-signal.js";

function createTrayIcon(): NativeImage {
  const image = nativeImage.createFromBuffer(
    Buffer.from(TRAY_ICON_PNG_1X, "base64"), { scaleFactor: 1 },
  );
  image.addRepresentation({
    scaleFactor: 2, buffer: Buffer.from(TRAY_ICON_PNG_2X, "base64"),
  });
  return image;
}

export interface DesktopWindowShell {
  prefs(): DesktopShellPrefs;
  isQuitting(): boolean;
  /** The current quit attempt was cancelled; closes hide to the tray again. */
  cancelQuit(): void;
  setAlwaysOnTop(value: boolean): Promise<DesktopShellPrefs>;
  dispose(): void;
}

export function attachDesktopWindowShell(window: BrowserWindow): DesktopWindowShell {
  let prefs = parseDesktopShellPrefs(undefined);
  let quitting = false;
  const path = join(app.getPath("userData"), "desktop-shell.json");
  const tray = new Tray(createTrayIcon());
  const show = (): void => {
    if (window.isDestroyed()) return;
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  };
  app.on("before-quit", () => {
    quitting = true;
  });
  tray.setToolTip("Coolto");
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "显示主窗口", click: show },
    { label: "退出 Coolto", click: () => app.quit() },
  ]));
  tray.on("click", show);
  void loadPrefs(path).then((loaded) => {
    prefs = loaded;
    if (!window.isDestroyed()) window.setAlwaysOnTop(prefs.alwaysOnTop);
  });
  window.on("closed", () => tray.destroy());
  return {
    prefs: () => prefs,
    isQuitting: () => quitting,
    cancelQuit: () => {
      quitting = false;
      resetQuitFlush();
      signalQuitCancelled();
    },
    setAlwaysOnTop: async (value) => {
      prefs = { alwaysOnTop: value };
      if (!window.isDestroyed()) window.setAlwaysOnTop(value);
      await savePrefs(path, prefs);
      return prefs;
    },
    dispose: () => {
      if (!tray.isDestroyed()) tray.destroy();
    },
  };
}

async function loadPrefs(path: string): Promise<DesktopShellPrefs> {
  try {
    return parseDesktopShellPrefs(JSON.parse(await readFile(path, "utf8")));
  } catch {
    return parseDesktopShellPrefs(undefined);
  }
}

async function savePrefs(path: string, prefs: DesktopShellPrefs): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(prefs)}\n`, "utf8");
}
