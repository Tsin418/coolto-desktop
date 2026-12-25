import { join } from "node:path";
import { writeFile } from "node:fs/promises";

import { app, BrowserWindow, dialog, ipcMain, Menu, net, safeStorage, screen, shell } from "electron";

import {
  configureLocalDiagnostics,
  recordLocalDiagnostic,
} from "../../diagnostics/local-event-log.js";
import { setHostLanguage, systemLanguage } from "./host-language.js";
import { answerFileDialogsForChecks } from "./check-file-dialogs.js";
import { registerDesktopIpc } from "./ipc.js";
import { setJobNetwork } from "./job-search/job-boards.js";
import { registerBrowserIpc } from "./browser/browser-ipc.js";
import { denyClientCertificateSelection } from "./browser/browser-client-certificate.js";
import { ElectronResumeCompilerService } from "./resume-compiler-service.js";
import { runResumeRendererQa } from "./dev-resume-renderer-qa.js";
import { initializeNativeProtection } from "./native-protection.js";
import { CalendarDeepLinkRouter } from "./calendar/calendar-deep-link-router.js";
import { appUserModelId } from "./app-identity.js";
import { startedInBackground } from "./login-item.js";
import { attachRendererCrashRecovery } from "./renderer-crash-recovery.js";
import { askAfterRepeatedCrash } from "./window-close-dialogs.js";
import { removeLeftoverTemporaryFiles } from "./leftover-temporary-files.js";
import { installMacAppMenu } from "./mac-app-menu.js";
import { preventDictionaryDownload } from "./spellcheck-offline.js";
import { windowSizeFor } from "./window-size.js";
import { putStorageKeyOnDisk, runsStorageKeySetup } from "./first-storage-key.js";
import { endSoonAfterQuit, watchSessions } from "./quit-finish.js";

let mainWindow: BrowserWindow | undefined;
if (process.platform === "win32" && app.isPackaged) app.setAppUserModelId(appUserModelId(app));
const calendarDeepLinks = new CalendarDeepLinkRouter(() => mainWindow);
calendarDeepLinks.listen();
calendarDeepLinks.acceptArguments(process.argv);
watchSessions(app);
const keySetup = runsStorageKeySetup(app, safeStorage);
// The key setup opens no page, so it has no cookies to save.
endSoonAfterQuit(app, !keySetup);
// Single instance: two processes writing the same conversation files corrupt
// each other's atomic saves (EPERM on rename); keep one instance and focus it.
if (keySetup) {
  // Only makes the key, and quits by itself.
} else if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  putStorageKeyOnDisk(app);
  app.on("second-instance", (_event, argv) => {
    calendarDeepLinks.acceptArguments(argv);
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  });
  app.whenReady().then(bootstrap);
}
initializeNativeProtection();
denyClientCertificateSelection(app);
preventDictionaryDownload(app);
answerFileDialogsForChecks(app, dialog);

function createWindow(): void {
  const isMac = process.platform === "darwin";
  const resumeCompiler = new ElectronResumeCompilerService(ipcMain);
  const window = new BrowserWindow({
    ...windowSizeFor({ width: 1280, height: 820, minWidth: 940, minHeight: 640 }, screen.getPrimaryDisplay().workArea),
    show: false,
    backgroundColor: "#fbfbfa",
    title: "Coolto",
    ...(isMac
      ? {
          titleBarStyle: "hiddenInset",
          trafficLightPosition: { x: 14, y: 16 },
        }
      : { frame: false }),
    webPreferences: {
      preload: join(__dirname, "../preload/index.cjs"),
      contextIsolation: true,
      devTools: !app.isPackaged,
      // Month and date fields follow the language of the app, not that of the system.
      enableBlinkFeatures: "LangAttributeAwareFormControlUI",
      nodeIntegration: false,
      sandbox: true,
    },
  });

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (
      url.startsWith("https://") ||
      (!app.isPackaged && url.startsWith("http://"))
    ) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });
  window.webContents.on("will-navigate", (event, url) => {
    const currentUrl = window.webContents.getURL();
    if (currentUrl && url !== currentUrl) {
      event.preventDefault();
    }
  });
  // Started with the computer it waits in the tray or the Dock until it is asked for.
  const background = startedInBackground(app, process.platform, process.argv);
  window.once("ready-to-show", () => {
    if (!background) window.show();
    calendarDeepLinks.flush();
    const screenshotPath = app.isPackaged
      ? undefined
      : process.env.COOLTO_SCREENSHOT_PATH;
    if (screenshotPath) {
      const screenshotDelay = Number.parseInt(
        process.env.COOLTO_SCREENSHOT_DELAY ?? "1200",
        10,
      );
      setTimeout(() => {
        void window.webContents.capturePage().then(async (image) => {
          await writeFile(screenshotPath, image.toPNG());
          app.quit();
        });
      }, Number.isFinite(screenshotDelay) ? screenshotDelay : 1200);
    }
  });
  window.on("closed", () => {
    resumeCompiler.dispose();
    mainWindow = undefined;
  });

  calendarDeepLinks.attach(window);

  // Load the renderer before heavy IPC/service wiring so CDP and ready-to-show
  // are not delayed (or starved) on environments where bootstrap work is slow.
  const loadRenderer = (): Promise<void> =>
    !app.isPackaged && process.env.ELECTRON_RENDERER_URL
      ? window.loadURL(process.env.ELECTRON_RENDERER_URL)
      : window.loadFile(join(__dirname, "../renderer/index.html"));
  void loadRenderer();
  attachRendererCrashRecovery(window, { reload: loadRenderer, askToReload: () => askAfterRepeatedCrash(window) });

  const browser = registerBrowserIpc(ipcMain, window);
  setJobNetwork((url, init) => net.fetch(url, init));
  registerDesktopIpc(ipcMain, window, resumeCompiler, browser.agentController,
    browser.pageOperator, browser.agentStatus, browser);
  mainWindow = window;
}

async function bootstrap(): Promise<void> {
  setHostLanguage(systemLanguage(app.getLocale()));
  installMacAppMenu((template) => Menu.setApplicationMenu(Menu.buildFromTemplate(template)));
  // Headless / keyring-less Linux (CI, cloud VMs): Electron safeStorage stays
  // unavailable without gnome-keyring/libsecret. Unpackaged builds always opt
  // into plaintext encryption; packaged OSS/box smoke may set
  // COOLTO_ALLOW_PLAINTEXT_SAFE_STORAGE=1 (never for production installs).
  if (
    process.platform === "linux" &&
    !safeStorage.isEncryptionAvailable() &&
    (
      !app.isPackaged ||
      process.env.COOLTO_ALLOW_PLAINTEXT_SAFE_STORAGE === "1"
    )
  ) {
    safeStorage.setUsePlainTextEncryption(true);
  }
  configureLocalDiagnostics(app.getPath("userData"));
  void recordLocalDiagnostic({
    action: "app_start",
    phase: "success",
    detail: { platform: process.platform, packaged: app.isPackaged },
  });
  if (!app.isPackaged && process.env.COOLTO_RESUME_QA === "1") {
    try {
      await runResumeRendererQa();
    } catch (error: unknown) {
      process.stderr.write(
        `${error instanceof Error ? error.stack ?? error.message : String(error)}\n`,
      );
      process.exitCode = 1;
    } finally {
      app.quit();
    }
    return;
  }

  await removeLeftoverTemporaryFiles(app.getPath("userData"));
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else mainWindow?.show();
  });
}

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
