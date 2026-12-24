import { Menu } from "electron";

import { hostLanguage } from "../host-language.js";
import type { BrowserWindowManager } from "./browser-window-manager.js";

/** What the chat can do with the open page. A native menu is not cut off by the page below the toolbar. */
export function openPageMenu(manager: Pick<BrowserWindowManager, "openPageInApp" | "shellCommands">): void {
  const { window } = manager.shellCommands;
  if (!window || window.isDestroyed()) return;
  const english = hostLanguage() === "en-US";
  Menu.buildFromTemplate([
    { id: "page-analyze", label: english ? "Analyze this job" : "分析这个岗位", click: () => manager.openPageInApp("analyze_jd") },
    { id: "page-context", label: english ? "Use this page in the chat" : "在对话里使用这个页面", click: () => manager.openPageInApp() },
  ]).popup({ window });
}
