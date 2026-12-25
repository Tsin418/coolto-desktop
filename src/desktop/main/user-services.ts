import type { BrowserWindow } from "electron";
import type { BrowserAgentController } from "../../browser/agent-control-types.js";
import type { BrowserPageOperator } from "../../browser/types.js";
import type { BrowserAgentStatusBridge } from "./browser/browser-agent-status-bridge.js";
import type { ResumePdfCompiler } from "../../resume/export/types.js";
import { clearUserServices } from "./clear-user-services.js";
import type { LocalWorkspace } from "./local-workspace.js";
import { quiesceUserAgentWork } from "./quiesce-user-agent-work.js";
import { resetBrowserSessionScope } from "./browser/browser-session.js";
import { searchStateWritten } from "./job-search/electron-search-state-store.js";
import { sheetImportsWritten } from "./application-library/electron-sheet-import-batches.js";
import { replySourcesWritten } from "./reply-sources/reply-source-ipc.js";
import { mailboxesWritten } from "./mail-connections/mailbox/electron-mailbox-store.js";
import { createUserServices } from "./create-user-services.js";
import { closeFillPad } from "./fill-pad/fill-pad-signal.js";
import type { UserServices } from "./user-services-contract.js";
import { localScopeDigest } from "../../privacy/local-scope.js";
import type { BrowserWindowManager } from "./browser/browser-window-manager.js";

export type { UserServices } from "./user-services-contract.js";

export class UserServicesResolver {
  private services: UserServices | undefined;
  private closing: UserServices | undefined;
  private creation: Promise<void> = Promise.resolve();
  private generation = 0;

  public constructor(
    private readonly workspace: LocalWorkspace,
    private readonly window: BrowserWindow,
    private readonly resumeCompiler: ResumePdfCompiler,
    private readonly browserAgentController: BrowserAgentController,
    private readonly browserPageOperator: BrowserPageOperator,
    private readonly browserAgentStatus: BrowserAgentStatusBridge,
    private readonly browserWindow: BrowserWindowManager,
  ) {}

  public get(): Promise<UserServices> {
    const next = this.creation.then(() => this.#build());
    this.creation = next.then(() => undefined, () => undefined);
    return next;
  }

  async #build(): Promise<UserServices> {
    const user = this.workspace.requireOwner();
    const apiBaseUrl = this.workspace.apiBaseUrl;
    const scopeDigest = localScopeDigest(apiBaseUrl, user.id);
    if (this.services?.ownerId === user.id &&
        this.services.apiBaseUrl === apiBaseUrl &&
        this.services.scopeDigest === scopeDigest) {
      return this.services;
    }
    if (this.services) await this.#clearNow("account_changed");
    const expectedGeneration = this.generation;
    const built = await createUserServices({
      workspace: this.workspace,
      window: this.window,
      resumeCompiler: this.resumeCompiler,
      browserAgentController: this.browserAgentController,
      browserPageOperator: this.browserPageOperator,
      browserAgentStatus: this.browserAgentStatus,
      browserWindow: this.browserWindow,
    });
    const current = (() => {
      try { return this.workspace.requireOwner(); } catch { return undefined; }
    })();
    const stillCurrent = expectedGeneration === this.generation &&
      current?.id === built.ownerId;
    if (!stillCurrent) {
      await clearUserServices({
        current: built,
        reason: "account_changed",
        browser: this.browserPageOperator,
        status: this.browserAgentStatus,
      });
      resetBrowserSessionScope();
      throw new Error("本机工作区在打开期间被关闭，请重试");
    }
    this.services = built;
    return built;
  }

  public current(): UserServices | undefined { return this.services; }
  /** False as soon as a clear begins: what still runs must not write the data back. */
  public isOpen(services: object): boolean { return this.services === services && this.closing !== services; }
  public quiesce(): Promise<void> {
    // It lies on top with the user's details, whatever the main window shows meanwhile.
    closeFillPad();
    return this.creation.then(async () => {
      const current = this.services;
      if (!current) return;
      this.closing = current;
      await quiesceUserAgentWork(current);
      // A check of the followed companies or of a mailbox may be writing its result right now.
      await Promise.all([searchStateWritten(), mailboxesWritten(), sheetImportsWritten(), replySourcesWritten()]);
    });
  }

  public clear(reason: "window_closed" | "account_changed" = "window_closed"): Promise<void> {
    ++this.generation;
    closeFillPad();
    const next = this.creation.then(() => this.#clearNow(reason));
    this.creation = next.then(() => undefined, () => undefined);
    return next;
  }

  async #clearNow(reason: "window_closed" | "account_changed"): Promise<void> {
    const current = this.services;
    this.services = undefined;
    try {
      await clearUserServices({
        current, reason, browser: this.browserPageOperator,
        status: this.browserAgentStatus,
      });
    } finally {
      resetBrowserSessionScope();
    }
  }

  /** Before a quit: the unfinished answer, and which records a table import made last. */
  public async flushPending(): Promise<void> {
    await Promise.all([this.services?.agent.flushPending(), sheetImportsWritten(), replySourcesWritten()]);
  }
}
