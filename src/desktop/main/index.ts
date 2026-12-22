import { join } from "node:path";
import { writeFile } from "node:fs/promises";

import { app, BrowserWindow, ipcMain, Menu, safeStorage, shell } from "electron";

import {
  configureLocalDiagnostics,
  recordLocalDiagnostic,
} from "../../diagnostics/local-event-log.js";
import { setHostLanguage, systemLanguage } from "./host-language.js";
import { registerDesktopIpc } from "./ipc.js";
import { registerBrowserIpc } from "./browser/browser-ipc.js";
import { denyClientCertificateSelection } from "./browser/browser-client-certificate.js";
import { ElectronResumeCompilerService } from "./resume-compiler-service.js";
import { runResumePerformanceQa } from "./resume-performance-qa.js";
import { runResumeRendererQa } from "./dev-resume-renderer-qa.js";
import { initializeNativeProtection } from "./native-protection.js";
import { CalendarDeepLinkRouter } from "./calendar/calendar-deep-link-router.js";
import { APP_USER_MODEL_ID } from "./app-identity.js";
import { attachRendererCrashRecovery } from "./renderer-crash-recovery.js";
import { askAfterRepeatedCrash } from "./window-close-dialogs.js";
import { installMacAppMenu } from "./mac-app-menu.js";
import { preventDictionaryDownload } from "./spellcheck-offline.js";

let mainWindow: BrowserWindow | undefined;
if (process.platform === "win32" && app.isPackaged) app.setAppUserModelId(APP_USER_MODEL_ID);
const calendarDeepLinks = new CalendarDeepLinkRouter(() => mainWindow);
calendarDeepLinks.listen();
calendarDeepLinks.acceptArguments(process.argv);
// Open-source Desktop never points at Coolto cloud or Credit.
// Single instance: two processes writing the same conversation files corrupt
// each other's atomic saves (EPERM on rename); keep one instance and focus it.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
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

function createWindow(): void {
  const isMac = process.platform === "darwin";
  const resumeCompiler = new ElectronResumeCompilerService(ipcMain);
  const window = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 940,
    minHeight: 640,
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
  window.once("ready-to-show", () => {
    window.show();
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
  if (
    !app.isPackaged &&
    process.env.COOLTO_RESUME_PERFORMANCE_QA === "1"
  ) {
    try {
      await runResumePerformanceQa();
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

  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else mainWindow?.show();
  });
}

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
