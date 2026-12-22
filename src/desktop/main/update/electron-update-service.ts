import type { AppUpdateState, UpdateStateEvent } from "../../shared/types.js";
import { onceQuitCancelled } from "../window-close-quit-signal.js";
import { locateAppBundle, recoverPendingBackup } from "./update-installer.js";
import {
  checkFailureEvent,
  failureEvent,
  hasInstallerFor,
  noInstallerEvent,
  unsupportedEvent,
} from "./update-problem.js";
import { startReplacement } from "./update-replacement.js";
import { prepareStaging } from "./update-staging.js";
import { initialState, reduceUpdateState } from "./update-state.js";
import type {
  ElectronUpdateServiceOptions,
  UpdateDriver,
  UpdateInfo,
} from "./update-types.js";

export type {
  ElectronUpdateServiceOptions,
  UpdateDriver,
  UpdateDriverEventMap,
  UpdateInfo,
} from "./update-types.js";

/**
 * Checks, downloads and installs only when the user asks for that very step. The app
 * makes no request to the release page at launch and installs nothing when it quits.
 */
export class ElectronUpdateService {
  private state: AppUpdateState;
  private readonly listeners = new Set<(state: AppUpdateState) => void>();
  private checkingPromise: Promise<void> | null = null;
  private downloadPromise: Promise<void> | null = null;
  private pendingUpdate: UpdateInfo | null = null;
  private readonly platform: NodeJS.Platform;
  /** Windows: electron-updater owns download+install (NSIS). macOS: self-owned. */
  private readonly nativeWindowsFlow: boolean;

  public constructor(
    private readonly driver: UpdateDriver,
    private readonly options: ElectronUpdateServiceOptions,
  ) {
    this.platform = options.platform ?? process.platform;
    this.nativeWindowsFlow = this.platform === "win32";
    this.state = initialState(options.currentVersion());
  }

  public init(): void {
    this.driver.forceDevUpdateConfig = this.options.forceDev ?? false;
    this.driver.autoDownload = false;
    this.driver.autoInstallOnAppQuit = false;
    this.driver.setFeedURL(this.options.feedUrl);
    this.driver.on("checking-for-update", () => this.apply({ type: "checking" }));
    this.driver.on("update-available", (info) => this.offer(info));
    this.driver.on("update-not-available", () => {
      this.pendingUpdate = null;
      this.apply({ type: "not-available" });
    });
    this.driver.on("error", (error) => this.fail(error));
    if (this.nativeWindowsFlow) {
      this.driver.on("download-progress", (progress) =>
        this.apply({ type: "download-progress", percent: progress.percent }),
      );
      this.driver.on("update-downloaded", (info) =>
        this.apply({
          type: "downloaded",
          version: info?.version ?? this.pendingUpdate?.version ?? "未知版本",
        }),
      );
    }
  }

  public getState(): AppUpdateState {
    return structuredClone(this.state);
  }

  public subscribe(listener: (state: AppUpdateState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public async checkForUpdates(): Promise<void> {
    if (this.downloadPromise || this.state.phase === "installing") return;
    if (this.checkingPromise) return this.checkingPromise;
    this.checkingPromise = (async () => {
      try {
        if (await this.driver.checkForUpdates() === null) this.apply(unsupportedEvent());
      } catch (error) {
        this.fail(error);
      } finally {
        this.checkingPromise = null;
      }
    })();
    return this.checkingPromise;
  }

  /** Starts the download of the version the last check found. */
  public async download(): Promise<void> {
    if (this.downloadPromise) return this.downloadPromise;
    const update = this.pendingUpdate;
    const { phase } = this.state;
    if (!update || (phase !== "available" && phase !== "error")) return;
    this.apply({ type: "download-started" });
    this.downloadPromise = (async () => {
      try {
        if (this.nativeWindowsFlow) await this.driver.downloadUpdate();
        else await this.stage(update);
      } catch (error) {
        this.apply(failureEvent(error, "install"));
      } finally {
        this.downloadPromise = null;
      }
    })();
    return this.downloadPromise;
  }

  public install(): void {
    const state = this.state;
    if (state.phase !== "downloaded" || !state.updateVersion) return;
    if (!this.options.isPackaged) {
      this.apply({
        type: "error",
        message: "开发模式不支持自动安装，请从发布页手动下载。",
        stage: "install",
        problem: "unsupported",
      });
      return;
    }
    if (this.nativeWindowsFlow) {
      try {
        this.apply({ type: "installing" });
        const version = state.updateVersion;
        this.driver.quitAndInstall(() => this.apply({ type: "downloaded", version }));
      } catch (error) {
        this.apply(failureEvent(error, "install"));
      }
      return;
    }
    this.apply({ type: "installing" });
    void this.dispatchReplacement(state.updateVersion);
  }

  /** Startup self-check: recovers a backup left by an interrupted update. */
  public async checkPendingInstall(): Promise<void> {
    if (!this.options.isPackaged) return;
    try {
      const recovered = await recoverPendingBackup(
        this.options.stagingRoot,
        locateAppBundle(this.options.exePath()),
      );
      if (!recovered) return;
      this.apply({
        type: "error",
        message: "上次更新未完成，已恢复当前版本，可重新检查更新。",
        stage: "install",
        problem: "interrupted",
      });
    } catch (error) {
      console.error("[update] recovery failed:", error);
    }
  }

  private offer(info: UpdateInfo): void {
    if (!hasInstallerFor(this.platform, info?.files)) {
      this.pendingUpdate = null;
      this.apply(noInstallerEvent(info?.version));
      return;
    }
    this.pendingUpdate = info;
    this.apply({ type: "available", version: info.version ?? "未知版本" });
  }

  /** electron-updater reports one failure twice: as an event and as a rejection. */
  private fail(error: unknown): void {
    if (this.downloadPromise || this.state.phase === "installing") {
      this.apply(failureEvent(error, "install"));
      return;
    }
    this.pendingUpdate = null;
    this.apply(checkFailureEvent(error, this.options.currentVersion()));
  }

  private async stage(update: UpdateInfo): Promise<void> {
    const version = update.version ?? "unknown";
    await prepareStaging({
      version,
      stagingRoot: this.options.stagingRoot,
      feedUrl: this.options.feedUrl,
      files: update.files ?? [],
      onProgress: (progress) =>
        this.apply({ type: "download-progress", percent: progress.percent }),
      ...(this.options.fetch ? { fetch: this.options.fetch } : {}),
      ...(this.options.download ? { download: this.options.download } : {}),
      ...(this.options.extractZip ? { extractZip: this.options.extractZip } : {}),
    });
    this.apply({ type: "downloaded", version });
  }

  private async dispatchReplacement(version: string): Promise<void> {
    try {
      const stopReplacement = await startReplacement(this.options, version);
      onceQuitCancelled(() => {
        stopReplacement();
        this.apply({ type: "downloaded", version });
      });
      this.options.quit();
    } catch (error) {
      this.apply(failureEvent(error, "install"));
    }
  }

  private apply(event: UpdateStateEvent): void {
    this.state = reduceUpdateState(this.state, event);
    const snapshot = this.getState();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}
