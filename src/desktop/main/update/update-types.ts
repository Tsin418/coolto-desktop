import type { dispatchReplaceScript } from "./update-installer.js";
import type { PrepareStagingInput } from "./update-staging.js";

export interface UpdateInfo {
  version?: string;
  files?: Array<{ url: string; sha512?: string; size?: number }>;
}

export interface UpdateDriverEventMap {
  "checking-for-update": () => void;
  "update-available": (info: UpdateInfo) => void;
  "update-not-available": (info: UpdateInfo) => void;
  "download-progress": (progress: { percent: number }) => void;
  "update-downloaded": (info: UpdateInfo) => void;
  "error": (error: Error) => void;
}

export interface UpdateDriver {
  /** Both stay false: nothing is downloaded or installed unless the user asks. */
  autoDownload: boolean;
  autoInstallOnAppQuit: boolean;
  forceDevUpdateConfig: boolean;
  setFeedURL(url: string): void;
  /** Resolves to null when this build does not check at all (run from source). */
  checkForUpdates(): Promise<unknown>;
  /** Windows: downloads the installer and verifies its SHA-512. */
  downloadUpdate(): Promise<unknown>;
  /**
   * Quits the app and runs the downloaded installer once it has closed (NSIS/Windows
   * flow). `onCancelled` runs if a window cancels that quit; nothing is installed then.
   */
  quitAndInstall(onCancelled: () => void): void;
  on<Event extends keyof UpdateDriverEventMap>(
    event: Event,
    listener: UpdateDriverEventMap[Event],
  ): unknown;
}

export interface ElectronUpdateServiceOptions {
  feedUrl: string;
  currentVersion: () => string;
  /** Enable update checks in unpackaged dev mode (local feed simulation). */
  forceDev?: boolean;
  /** Whether the app is packaged (install only runs for packaged apps). */
  isPackaged: boolean;
  /** Path of the running executable, used to locate the app bundle. */
  exePath: () => string;
  /** Root directory that holds per-version staging folders. */
  stagingRoot: string;
  /** Called to exit the app after replacement is dispatched. */
  quit: () => void;
  /** Injected for tests. */
  download?: PrepareStagingInput["download"];
  extractZip?: PrepareStagingInput["extractZip"];
  /** macOS download: Electron's fetch follows the system proxy, Node's does not. */
  fetch?: typeof fetch;
  replaceApp?: typeof dispatchReplaceScript;
  launchCommand?: string;
  /**
   * Process platform; defaults to process.platform. Windows runs the native
   * electron-updater NSIS flow (downloadUpdate + quitAndInstall); macOS keeps
   * the self-owned zip staging/replace flow.
   */
  platform?: NodeJS.Platform;
}
