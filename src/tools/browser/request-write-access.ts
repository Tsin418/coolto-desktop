import type { AgentTool } from "@earendil-works/pi-agent-core";
import { Type } from "@earendil-works/pi-ai";

import { ApprovalManager } from "../../approvals/approval-manager.js";
import type { TaskPageAccess } from "../../agent-task/task-page-access.js";
import type { BrowserPageOperator } from "../../browser/types.js";
import {
  createBrowserWriteAccessApprovalDraft,
  createBrowserWriteAccessApprovalPayload,
} from "../../browser/write-access-approval.js";

/** The AgentTask that runs in this conversation, if one does: it needs a permission of its own. */
export interface TaskPageAccessPort {
  running(): Promise<{ id: string; activeRunId: string | null } | null>;
  access: TaskPageAccess;
}

const parameters = Type.Object({
  reason: Type.String({
    minLength: 4,
    maxLength: 200,
    description:
      "向用户解释为何需要写权限（例如「填写 Boss 直聘投递表单」）。" +
      "文案会展示在审批卡片上，请写清楚具体网站/操作意图。",
  }),
});

/**
 * B3: 写权限闸门。所有 browser_* 写工具的前置依赖。
 * 复用 ApprovalManager 弹审批卡，用户点接受后 executor 翻主进程标志位。
 * Agent 无法自行开启写权限；页面注入的不可信文本骗不过主进程。
 */
export function createRequestWriteAccessTool(
  operator: BrowserPageOperator,
  approvalManager: ApprovalManager,
  tasks?: TaskPageAccessPort,
): AgentTool<typeof parameters> {
  return {
    name: "request_write_access",
    label: "请求浏览器写权限",
    description:
      "在控制内置浏览器（新建/切换/关闭标签、导航/前进/后退/刷新），或向页面写入任何内容" +
      "（填字段/勾选/点击/滚动/打标 data-fill-id）之前，" +
      "必须先调用本工具请求写权限。工具会弹出用户审批卡片，用户点击接受后，主进程才会" +
      "翻开写权限标志位。写权限自动失效：切到别的网站、5 分钟无操作、用户主动结束时收回。" +
      "永远不要尝试自行开启或绕过写权限。",
    parameters,
    execute: async (_toolCallId, params) => {
      // 授权只对获批的标签与网站有效：在别的页面上必须重新弹卡，不能回答「已授予」。
      const access = operator.checkWriteAccess();
      if (!access.ok && operator.isReviewing()) throw new Error(access.message);
      const target = operator.activeWriteTarget?.() ?? null;
      const task = await tasks?.running();
      if (task && tasks) {
        if (!target?.origin) throw new Error("还没有打开要操作的网页，请先打开它再申请。");
        if (tasks.access.wasRefused(task.id, target.origin)) {
          throw new Error(`用户没有允许操作 ${target.origin}，不要再次申请。请用 task_need_user 说明情况并停下。`);
        }
      }
      // While a task runs the host opens the gate call by call, so only its own card counts.
      if (task && tasks
        ? tasks.access.covers(task.id, task.activeRunId ?? "", target ?? { tabId: null, origin: null })
        : access.ok) {
        return {
          content: [
            {
              type: "text",
              text: "写权限已授予；可直接使用 browser_tag_elements / browser_fill_field 等写工具。",
            },
          ],
          details: { alreadyGranted: true },
        };
      }
      // 审批绑定申请时的活跃标签与网站；接受时若已变化，executor 拒绝授予。
      const payload = createBrowserWriteAccessApprovalPayload(
        params.reason,
        target?.tabId ?? null,
        target?.origin ?? null,
      );
      const approval = await approvalManager.request(
        createBrowserWriteAccessApprovalDraft(payload, {
          ...(target?.title ? { tabTitle: target.title } : {}), ...(task ? { taskId: task.id } : {}),
        }),
        payload,
      );
      if (task) tasks?.access.asked(approval.id, task.id, target ?? { tabId: null, origin: null });
      const summary = {
        approvalRequestId: approval.id,
        reason: params.reason,
        instruction: task
          ? "确认卡已显示。请立即调用 task_need_user(reason=approval) 等待；收到 approval.accepted 后，" +
            "重新 browser_snapshot 和 browser_tag_elements 再填写。approval.rejected 时不得再次申请。"
          : "已弹出用户审批卡片，本轮到此结束。用户接受后你才可以调用其他 browser_* 写工具。",
      };
      return {
        content: [{ type: "text", text: JSON.stringify(summary) }],
        details: summary,
        // The card says what is about to happen; one more model request would only repeat it.
        // A task still has to call task_need_user.
        ...(task ? {} : { terminate: true }),
      };
    },
  };
}
