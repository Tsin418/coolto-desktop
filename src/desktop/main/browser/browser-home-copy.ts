import type { BrowserLocale } from "../../shared/types.js";

export interface HomeCopy {
  brand: string;
  continueTask: string;
  pageTitle: string;
  taskActive: string;
  taskWaiting: string;
  placeholder: string;
  updatedAt: string;
}

export function homeActionLabel(value: string, locale: BrowserLocale): string {
  if (locale === "zh-CN") return value;
  return ({
    "等待你审核页面修改": "Review page changes",
    "等待你确认": "Complete the pending approval",
    "完成待确认操作": "Complete the pending approval",
    "等待你回答": "Answer Agent",
    "等待你交还控制": "Return control to Agent",
    "继续任务": "Resume task",
  } as Record<string, string>)[value] ?? value;
}

export function homeCopy(locale: BrowserLocale): HomeCopy {
  return locale === "en-US"
    ? {
        brand: "Coolto",
        continueTask: "Continue task",
        pageTitle: "Coolto Browser",
        taskActive: "Current task",
        taskWaiting: "Needs your attention",
        placeholder: "Search or enter a web address",
        updatedAt: "Updated",
      }
    : {
        brand: "Coolto",
        continueTask: "继续任务",
        pageTitle: "Coolto 浏览器",
        taskActive: "当前任务",
        taskWaiting: "等待你处理",
        placeholder: "搜索或输入网址",
        updatedAt: "更新于",
      };
}
