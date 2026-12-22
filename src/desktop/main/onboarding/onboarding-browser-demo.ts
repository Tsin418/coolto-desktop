import { mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { app } from "electron";
import { localScopeKey } from "../../../privacy/local-scope.js";

import type { BrowserPageOperator, FormElementSummary } from "../../../browser/types.js";
import { hostLanguage, hostText } from "../host-language.js";
import type { BrowserTab } from "../browser/browser-tab.js";
import type { BrowserWindowManager } from "../browser/browser-window-manager.js";

const PAGE_TITLE = "Coolto 示例申请";
/** The address BrowserWindowManager shows for the tour's page; no web page can have it. */
const PAGE_ADDRESS = "coolto://onboarding/example-application";

/** Which tab holds the grant decides whether a pending review is the tour's own. */
type TourPageOperator = BrowserPageOperator & { grantedTabId?(): string | null };

export class OnboardingBrowserDemo {
  readonly #directory: string;
  #opening: Promise<void> | undefined;

  public constructor(
    apiBaseUrl: string,
    ownerId: string,
    private readonly browser: BrowserWindowManager,
    private readonly operator: TourPageOperator,
  ) {
    this.#directory = join(app.getPath("userData"), "onboarding-demo", localScopeKey(apiBaseUrl, ownerId));
  }

  /** Opens the test page, replacing the one an earlier click opened. */
  public openAndFill(theme: "light" | "dark"): Promise<void> {
    this.#opening ??= this.#openAndFill(theme).finally(() => { this.#opening = undefined; });
    return this.#opening;
  }

  async #openAndFill(theme: "light" | "dark"): Promise<void> {
    this.#endOwnReview();
    const existing = new Set(this.#tabs().map((tab) => tab.id));
    let granted = false;
    try {
      await this.#prepareResume();
      this.browser.openOnboardingDemo(demoPageUrl(theme), theme);
      const tabId = await this.#waitForPage(existing);
      // Only now: closing the last tab would close the window.
      this.#closeTabs((tab) => isTourTab(tab) && tab.id !== tabId);
      this.operator.grantWriteAccess("填写 Coolto 本地一次性示例申请页");
      granted = true;
      await this.#fill();
      this.operator.enterReview();
    } catch (error) {
      console.warn("[onboarding-demo] test page not ready:",
        error instanceof Error ? error.message : String(error));
      if (granted) this.operator.revokeWriteAccess("onboarding_demo_failed");
      this.#closeTabs(isTourTab);
      throw new Error("测试页面没有准备好，请点击“重新打开测试页面”再试一次。", { cause: error });
    }
  }

  async #fill(): Promise<void> {
    const elements = await this.operator.tagElements();
    await this.operator.fillField(requireField(elements, "姓名").fillId, hostText("林小满（示例）"));
    await this.operator.fillField(
      requireField(elements, "简历联系邮箱").fillId,
      "demo@coolto.example",
    );
    await this.operator.fillField(requireField(elements, "所在地").fillId, "Hong Kong");
    await this.operator.uploadFile(
      requireField(elements, "测试简历").fillId,
      [this.#resumePath],
    );
  }

  /** A review on any other page is the user's to finish: the tour neither ends nor accepts it. */
  #endOwnReview(): void {
    if (!this.operator.isReviewing()) return;
    const reviewed = this.operator.grantedTabId?.();
    if (!this.#tabs().some((tab) => tab.id === reviewed && isTourTab(tab))) {
      throw new Error("浏览器里还有一批填写等待你审核，请先在那个页面接受或拒绝，再打开测试页面。");
    }
    this.operator.revokeWriteAccess("onboarding_demo_reopened");
  }

  get #resumePath(): string {
    return join(this.#directory, `${hostText("Coolto-示例岗位简历")}.pdf`);
  }

  #tabs(): readonly BrowserTab[] { return this.browser.tabs?.allTabs() ?? []; }

  #closeTabs(matches: (tab: BrowserTab) => boolean): void {
    for (const tab of this.#tabs().filter(matches)) this.browser.tabs?.closeTab(tab.id);
  }

  public async cleanup(): Promise<void> {
    this.operator.revokeWriteAccess("onboarding_demo_complete");
    this.browser.close();
    await rm(this.#directory, { recursive: true, force: true, maxRetries: 5 });
  }

  async #prepareResume(): Promise<void> {
    await mkdir(this.#directory, { recursive: true, mode: 0o700 });
    await writeFile(this.#resumePath, minimalPdf(), { mode: 0o600 });
  }

  async #waitForPage(existing: ReadonlySet<string>): Promise<string> {
    const deadline = Date.now() + 12_000;
    let openedId: string | undefined;
    while (Date.now() < deadline) {
      const opened = this.#tabs().filter((tab) => !existing.has(tab.id));
      openedId ??= opened[0]?.id;
      const tab = opened.find(isTourTab);
      const state = tab?.getState();
      if (tab && state?.title === hostText(PAGE_TITLE) && !state.isLoading) {
        this.browser.tabs?.select(tab.id);
        return tab.id;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    // It never got as far as its address, so it is still blank.
    this.#closeTabs((tab) => tab.id === openedId && tab.getState().url === null);
    // The window was opened for the tour and has nothing to show.
    if (existing.size === 0 && this.#tabs().length === 0) this.browser.close();
    throw new Error("local test page did not load in time");
  }
}

function isTourTab(tab: BrowserTab): boolean {
  return tab.getState().url === PAGE_ADDRESS;
}

function requireField(
  fields: FormElementSummary[],
  label: string,
): FormElementSummary {
  const field = fields.find((candidate) => candidate.label.includes(hostText(label)));
  if (!field) throw new Error(`示例申请页缺少字段：${label}`);
  return field;
}

function demoPageUrl(theme: "light" | "dark"): string {
  const dark = theme === "dark";
  const html = `<!doctype html><html lang="${hostLanguage()}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${hostText(PAGE_TITLE)}</title>
<style>body{font:15px system-ui;margin:0;background:${dark ? "#181818" : "#f7f7f5"};color:${dark ? "#eee" : "#222"}}
main{max-width:760px;margin:48px auto;padding:28px;background:${dark ? "#242424" : "#fff"};border-radius:12px}
h1{font-size:24px;margin:0 0 6px}p{color:${dark ? "#aaa" : "#666"}}form{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:24px}
label{display:grid;gap:6px}input{font:inherit;padding:10px;border:1px solid ${dark ? "#444" : "#ccc"};border-radius:8px;background:transparent;color:inherit}
.wide{grid-column:1/-1}.note{margin-top:22px;padding:12px;border-radius:8px;background:${dark ? "#303030" : "#eee"}}</style></head>
<body><main><h1>${hostText("Nova Labs · 数据分析师")}</h1><p>${hostText("Coolto 本地示例申请页，不会连接或提交到任何外部网站。")}</p>
<form onsubmit="return false"><label>${hostText("姓名")}<input name="fullName" autocomplete="off"></label>
<label>${hostText("简历联系邮箱")}<input name="email" type="email" autocomplete="off"></label>
<label>${hostText("所在地")}<input name="location" autocomplete="off"></label>
<label>${hostText("测试简历")}<input name="resume" type="file" accept=".pdf"></label></form>
<div class="note">${hostText("填写后，请在页面上逐项接受或拒绝。")}</div></main></body></html>`;
  return `data:text/html;charset=UTF-8,${encodeURIComponent(html)}`;
}

function minimalPdf(): Buffer {
  return Buffer.from(
    "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n" +
    "2 0 obj<</Type/Pages/Count 0/Kids[]>>endobj\n" +
    "trailer<</Root 1 0 R>>\n%%EOF\n",
  );
}
