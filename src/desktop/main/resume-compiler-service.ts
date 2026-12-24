import { randomUUID } from "node:crypto";
import { join, resolve } from "node:path";

import {
  app,
  BrowserWindow,
  type IpcMain,
  type IpcMainEvent,
} from "electron";

import {
  RESUME_COMPILE_CHANNEL,
  RESUME_COMPILE_RESULT_CHANNEL,
  type ResumeCompileResponse,
  type ResumeCompileResult,
} from "../../resume/compiler-types.js";
import type { ResumeStructure } from "../../resume/types.js";
import type { ResumePdfCompiler, ResumePdfCompilation } from "../../resume/export/types.js";

/**
 * The page cuts off what does not fit; a longer resume goes on, with the same margins on each page.
 * Inserted styles come before those of the document: the longer selectors win over its print rules.
 */
const MORE_PAGES_CSS = `
  html:root, html:root body, html:root #resume-renderer-root, html:root .resume-document-frame,
  html:root .resume-document-page, html:root .resume-document-content-box {
    height: auto !important; overflow: visible !important;
  }
  html:root .resume-document-page { box-decoration-break: clone; -webkit-box-decoration-break: clone; }
`;

interface PendingCompile {
  resolve(result: ResumeCompileResult): void;
  reject(error: Error): void;
  timeout: ReturnType<typeof setTimeout>;
}

export class ElectronResumeCompilerService implements ResumePdfCompiler {
  readonly #ipcMain: IpcMain;
  readonly #pending = new Map<string, PendingCompile>();
  readonly #handleCompileResponse: (
    event: IpcMainEvent,
    response: ResumeCompileResponse,
  ) => void;
  #operationQueue: Promise<void> = Promise.resolve();
  #window: BrowserWindow | undefined;
  #loadPromise: Promise<void> | undefined;
  #disposed = false;

  public constructor(ipcMain: IpcMain) {
    this.#ipcMain = ipcMain;
    this.#handleCompileResponse = this.#onCompileResponse.bind(this);
    this.#ipcMain.on(
      RESUME_COMPILE_RESULT_CHANNEL,
      this.#handleCompileResponse,
    );
  }

  public async compile(
    structure: ResumeStructure,
    fixtureId?: string,
  ): Promise<ResumeCompileResult> {
    return this.#enqueue(() => this.#compileNow(structure, fixtureId));
  }

  public async compileForPdf(
    structure: ResumeStructure,
    fixtureId?: string,
    captureScreenshot = false,
    allowUnqualified = false,
  ): Promise<ResumePdfCompilation> {
    return this.#enqueue(async () => {
      const result = await this.#compileNow(structure, fixtureId);
      if (!result.qualified && !allowUnqualified) {
        throw new Error("Refusing to print an unqualified resume candidate");
      }
      const window = await this.#ensureWindow();
      const flowing = result.pageCount > 1 ? await window.webContents.insertCSS(MORE_PAGES_CSS) : undefined;
      const pdf = await window.webContents.printToPDF({
        pageSize: "A4",
        landscape: false,
        displayHeaderFooter: false,
        printBackground: true,
        scale: 1,
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
        preferCSSPageSize: true,
        // Reading order and language, for screen readers and applicant tracking systems.
        generateTaggedPDF: true,
      }).finally(async () => { if (flowing) await window.webContents.removeInsertedCSS(flowing); });
      const screenshot = captureScreenshot
        ? (await window.webContents.capturePage()).toPNG()
        : undefined;
      return {
        result,
        pdf,
        ...(screenshot ? { screenshot } : {}),
      };
    });
  }

  async #compileNow(
    structure: ResumeStructure,
    fixtureId?: string,
  ): Promise<ResumeCompileResult> {
    const window = await this.#ensureWindow();
    const requestId = randomUUID();
    const result = new Promise<ResumeCompileResult>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.#pending.delete(requestId);
        reject(new Error("Resume Chromium compilation timed out"));
      }, 20_000);
      this.#pending.set(requestId, { resolve, reject, timeout });
    });
    window.webContents.send(RESUME_COMPILE_CHANNEL, {
      requestId,
      structure,
      ...(fixtureId ? { fixtureId } : {}),
    });
    return result;
  }

  public dispose(): void {
    this.#disposed = true;
    this.#ipcMain.removeListener(
      RESUME_COMPILE_RESULT_CHANNEL,
      this.#handleCompileResponse,
    );
    for (const pending of this.#pending.values()) {
      clearTimeout(pending.timeout);
      pending.reject(new Error("Resume compiler was disposed"));
    }
    this.#pending.clear();
    this.#window?.destroy();
    this.#window = undefined;
    this.#loadPromise = undefined;
  }

  #onCompileResponse(
    event: IpcMainEvent,
    response: ResumeCompileResponse,
  ): void {
    if (!this.#window || event.sender !== this.#window.webContents) return;
    const pending = this.#pending.get(response.requestId);
    if (!pending) return;
    clearTimeout(pending.timeout);
    this.#pending.delete(response.requestId);
    if (response.error) {
      pending.reject(new Error(response.error));
      return;
    }
    if (!response.result) {
      pending.reject(new Error("Resume renderer returned no compile result"));
      return;
    }
    pending.resolve(response.result);
  }

  #enqueue<T>(operation: () => Promise<T>): Promise<T> {
    if (this.#disposed) {
      return Promise.reject(new Error("Resume compiler was disposed"));
    }
    const result = this.#operationQueue.then(operation);
    this.#operationQueue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  async #ensureWindow(): Promise<BrowserWindow> {
    if (this.#disposed) {
      throw new Error("Resume compiler was disposed");
    }
    if (this.#window && !this.#window.isDestroyed()) {
      await this.#loadPromise;
      return this.#window;
    }
    // Renderer assets live next to the bundle by default
    // (out/cli/electron-main.cjs -> out/renderer, out/preload). A custom
    // entry bundle can point RESUME_RENDERER_DIR at the directory holding
    // the renderer/ and preload/ folders instead of relocating the bundle.
    const rendererRoot = !app.isPackaged && process.env.RESUME_RENDERER_DIR
      ? resolve(process.env.RESUME_RENDERER_DIR)
      : join(__dirname, "..");
    const window = new BrowserWindow({
      width: 900,
      height: 1200,
      useContentSize: true,
      show: false,
      backgroundColor: "#ffffff",
      webPreferences: {
        preload: join(rendererRoot, "preload/resume.cjs"),
        contextIsolation: true,
        devTools: !app.isPackaged,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
        // Line heights snap to device pixels, so a window at the monitor's scale measured up to
        // 0.8% less of the page than printToPDF lays out. Rendering offscreen at scale 1 matches
        // the PDF on every display, and its frames are not throttled like a hidden window's.
        offscreen: { deviceScaleFactor: 1 },
        partition: `resume-renderer-${process.pid}`,
      },
    });
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.on("will-navigate", (event, destination) => {
      const current = window.webContents.getURL();
      if (current && destination !== current) event.preventDefault();
    });
    const developmentRendererUrl = !app.isPackaged
      ? process.env.ELECTRON_RENDERER_URL
      : undefined;
    if (!developmentRendererUrl) {
      window.webContents.session.webRequest.onBeforeRequest(
        { urls: ["http://*/*", "https://*/*"] },
        (_details, callback) => callback({ cancel: true }),
      );
    }
    this.#window = window;
    this.#loadPromise = developmentRendererUrl
      ? window.loadURL(`${developmentRendererUrl}/resume.html`)
      : window.loadFile(join(rendererRoot, "renderer/resume.html"));
    window.on("closed", () => {
      if (this.#window === window) {
        this.#window = undefined;
        this.#loadPromise = undefined;
      }
    });
    await this.#loadPromise;
    return window;
  }
}
