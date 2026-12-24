import type { ApprovalDraft } from "../approvals/types.js";

export const BROWSER_WRITE_ACCESS_ACTION_TYPE = "browser.write_access";
export const BROWSER_WRITE_ACCESS_APPROVAL_SCOPE = "browser.write_access";

export interface BrowserWriteAccessApprovalPayload {
  reason: string;
  tabId: string | null;
  origin: string | null;
}

export function createBrowserWriteAccessApprovalDraft(
  payload: BrowserWriteAccessApprovalPayload,
  shown: { tabTitle?: string; taskId?: string } = {},
): ApprovalDraft {
  const summary = [
    { label: "要做什么", value: payload.reason },
    ...(payload.origin
      ? [{ label: "哪个网站", value: payload.origin }]
      : []),
    ...(shown.tabTitle ? [{ label: "页面标题", value: shown.tabTitle.slice(0, 80) }] : []),
  ];
  if (shown.taskId) return {
    actionType: BROWSER_WRITE_ACCESS_ACTION_TYPE,
    scopeKey: `${BROWSER_WRITE_ACCESS_APPROVAL_SCOPE}:task:${shown.taskId}`,
    risk: "write",
    title: "允许后台任务操作当前浏览器页面",
    description: "确认后，任务会继续在这个标签页填写和勾选。提交仍由你自己点。",
    preview: {
      summary,
      warnings: ["离开这个网站、这次运行结束或 5 分钟不操作就停。拒绝的话任务会停下。"],
    },
  };
  return {
    actionType: BROWSER_WRITE_ACCESS_ACTION_TYPE,
    scopeKey: BROWSER_WRITE_ACCESS_APPROVAL_SCOPE,
    risk: "write",
    title: "允许 AI 操作当前浏览器页面",
    description: "确认后，AI 会在这个标签页填写和勾选。提交和发送只能你自己点。",
    preview: {
      summary,
      warnings: ["换网站、换标签页或 5 分钟不操作就停。"],
    },
  };
}

export function createBrowserWriteAccessApprovalPayload(
  reason: string,
  tabId: string | null,
  origin: string | null,
): BrowserWriteAccessApprovalPayload {
  return { reason, tabId, origin };
}

/**
 * 审批卡只对申请时的标签与网站有效：接受时活跃标签或其 origin 已变化则返回拒绝原因，
 * 避免授权落到卡片从未展示过的页面。一致时返回 null。
 */
export function browserWriteAccessTargetMismatch(
  payload: BrowserWriteAccessApprovalPayload,
  current: { tabId: string; origin: string | null } | null,
): string | null {
  if ((current?.tabId ?? null) === payload.tabId &&
      (current?.origin ?? null) === payload.origin) return null;
  return `当前活跃标签或网站已不是申请写权限时的页面（申请时：${payload.origin ?? "无活跃页面"}），` +
    "本次未授予写权限。请切回原页面后重新调用 request_write_access。";
}

export function readBrowserWriteAccessPayload(
  payload: unknown,
): BrowserWriteAccessApprovalPayload {
  if (
    !payload ||
    typeof payload !== "object" ||
    typeof (payload as { reason?: unknown }).reason !== "string"
  ) {
    throw new Error("写权限审批 Payload 无效");
  }
  const raw = payload as {
    reason: string;
    tabId?: unknown;
    origin?: unknown;
  };
  return {
    reason: raw.reason,
    tabId: typeof raw.tabId === "string" ? raw.tabId : null,
    origin: typeof raw.origin === "string" ? raw.origin : null,
  };
}
