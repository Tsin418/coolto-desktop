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
    { label: "操作意图", value: payload.reason },
    ...(payload.origin
      ? [{ label: "作用站点", value: payload.origin }]
      : []),
    ...(shown.tabTitle ? [{ label: "页面标题", value: shown.tabTitle.slice(0, 80) }] : []),
  ];
  if (shown.taskId) return {
    actionType: BROWSER_WRITE_ACCESS_ACTION_TYPE,
    scopeKey: `${BROWSER_WRITE_ACCESS_APPROVAL_SCOPE}:task:${shown.taskId}`,
    risk: "write",
    title: "允许后台任务操作当前浏览器页面",
    description: "接受后，这个任务会继续运行，并在这个标签页填写、勾选、点击非提交按钮。" +
      "提交申请会另外请你确认。",
    preview: {
      summary,
      warnings: [
        "只对这个标签页和这个网站有效；这次运行结束、离开网站或 5 分钟没有操作时自动失效。",
        "拒绝后任务会停下，不会再次询问，除非你让它继续。",
      ],
    },
  };
  return {
    actionType: BROWSER_WRITE_ACCESS_ACTION_TYPE,
    scopeKey: BROWSER_WRITE_ACCESS_APPROVAL_SCOPE,
    risk: "write",
    title: "允许 AI 操作当前浏览器页面",
    description:
      "接受后 AI 可在当前活跃标签页填写、勾选、点击非提交按钮。" +
      "AI 永远不会点击提交/发送按钮，最终提交仍由你手动完成。" +
      "5 分钟无操作、切换到其他网站或你主动结束时权限自动收回。",
    preview: {
      summary,
      warnings: [
        "AI 不会点击提交/发送按钮；最终提交请你手动完成。",
        "写权限仅作用于当前标签页与当前网站，切换网站将自动失效。",
      ],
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
