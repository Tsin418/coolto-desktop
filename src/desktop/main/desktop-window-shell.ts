import { readFileSync } from "node:fs";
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

import type { DesktopShellPrefs } from "../shared/types.js";
import { parseDesktopShellPrefs, type StoredShellPrefs } from "./desktop-shell-prefs.js";
import { hostText, onHostLanguageChanged } from "./host-language.js";
import { loginItem } from "./login-item.js";
import { setNoticesHidden } from "./notice-privacy.js";
import { resetQuitFlush } from "./quit-flush.js";
import { TRAY_ICON_PNG_1X, TRAY_ICON_PNG_2X } from "./tray-icon-data.js";
import { askFirstClose, type WindowCloseRules } from "./window-close-dialogs.js";
import { pageBlocksUnload } from "./page-unsaved-check.js";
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

export interface DesktopWindowShell extends WindowCloseRules {
  prefs(): DesktopShellPrefs;
  isQuitting(): boolean;
  /** The current quit attempt was cancelled; closes hide to the tray again. */
  cancelQuit(): void;
  setAlwaysOnTop(value: boolean): Promise<DesktopShellPrefs>;
  setCloseToTray(value: boolean): Promise<DesktopShellPrefs>;
  setHideNoticeNames(value: boolean): Promise<DesktopShellPrefs>;
  setOpenAtLogin(value: boolean): DesktopShellPrefs;
  dispose(): void;
}

export function attachDesktopWindowShell(window: BrowserWindow): DesktopWindowShell {
  let prefs = parseDesktopShellPrefs(undefined);
  let quitting = false;
  const path = join(app.getPath("userData"), "desktop-shell.json");
  // Read at once: the first reminder may be shown before anything has been waited for.
  setNoticesHidden(savedPrefs(path).hideNoticeNames === true);
  const login = loginItem(app);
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
  const buildMenu = (): void => tray.setContextMenu(Menu.buildFromTemplate([
    { label: hostText("显示主窗口"), click: show },
    { label: hostText("退出 Coolto"), click: () => app.quit() },
  ]));
  buildMenu();
  const stopLanguage = onHostLanguageChanged(buildMenu);
  tray.on("click", show);
  void loadPrefs(path).then((loaded) => {
    prefs = loaded;
    if (!window.isDestroyed()) window.setAlwaysOnTop(prefs.alwaysOnTop);
  });
  window.on("closed", () => {
    stopLanguage();
    tray.destroy();
  });
  // Closing the window keeps every macOS app running; the Dock and Cmd+Q are how it ends.
  const mac = process.platform === "darwin";
  const view = (): DesktopShellPrefs => {
    const openAtLogin = login.enabled();
    return {
      alwaysOnTop: prefs.alwaysOnTop, closeToTray: mac || prefs.closeToTray !== false,
      ...(prefs.hideNoticeNames ? { hideNoticeNames: true } : {}),
      ...(openAtLogin === undefined ? {} : { openAtLogin }),
    };
  };
  const change = async (next: Partial<StoredShellPrefs>): Promise<DesktopShellPrefs> => {
    prefs = { ...prefs, ...next };
    await savePrefs(path, prefs);
    return view();
  };
  return {
    prefs: view,
    isQuitting: () => quitting,
    cancelQuit: () => {
      quitting = false;
      resetQuitFlush();
      signalQuitCancelled();
    },
    setAlwaysOnTop: async (value) => {
      if (!window.isDestroyed()) window.setAlwaysOnTop(value);
      return change({ alwaysOnTop: value });
    },
    setCloseToTray: (value) => change({ closeToTray: value }),
    setHideNoticeNames: (value) => {
      setNoticesHidden(value);
      const { hideNoticeNames: _before, ...rest } = prefs;
      prefs = rest;
      return change(value ? { hideNoticeNames: true } : {});
    },
    setOpenAtLogin: (value) => {
      login.set(value);
      return view();
    },
    closeQuits: () => !view().closeToTray,
    pageBlocksQuit: () => pageBlocksUnload(window),
    firstClose: () => {
      if (mac || prefs.closeToTray !== undefined) return undefined;
      return askFirstClose(window).then(async (answer) => {
        // A setting that cannot be saved only means that the question comes again.
        if (answer !== "stay") await change({ closeToTray: answer === "hide" }).catch(() => undefined);
        return answer;
      });
    },
    dispose: () => {
      stopLanguage();
      if (!tray.isDestroyed()) tray.destroy();
    },
  };
}

function savedPrefs(path: string): StoredShellPrefs {
  try {
    return parseDesktopShellPrefs(JSON.parse(readFileSync(path, "utf8")));
  } catch {
    return parseDesktopShellPrefs(undefined);
  }
}

async function loadPrefs(path: string): Promise<StoredShellPrefs> {
  try {
    return parseDesktopShellPrefs(JSON.parse(await readFile(path, "utf8")));
  } catch {
    return parseDesktopShellPrefs(undefined);
  }
}

async function savePrefs(path: string, prefs: StoredShellPrefs): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(prefs)}\n`, "utf8");
}
