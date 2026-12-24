import { reactive, watch } from "vue";

import type { DesktopApi, MailConnectionView } from "../../../shared/types.js";
import { translate } from "../i18n/locale.js";
import { initialMailSource, mailSourceInput } from "./mail-source.js";
import { useTaskProposal } from "./use-task-proposal.js";

export function useMailScheduleLoopDialog(input: {
  api: DesktopApi;
  connections: MailConnectionView[];
  started(taskId: string): void;
}) {
  const { prepare, fail, ...task } = useTaskProposal(input.api, input.started);
  const form = reactive({
    goal: translate("定时检查求职邮件，把面试安排和结果整理给我确认"),
    ...initialMailSource(input.connections),
    received: true,
    sent: false,
    pollIntervalMinutes: 15,
    validDays: 30,
  });
  watch(() => form.browserWebmail, (enabled) => {
    if (!enabled) form.sent = false;
  });

  async function review(): Promise<void> {
    if (!form.goal.trim()) return fail("请写下这个任务要做什么");
    const directions = [
      ...(form.received ? ["received" as const] : []),
      ...(form.sent ? ["sent" as const] : []),
    ];
    if (!directions.length) return fail("请至少选择收件或发件");
    if (!form.browserWebmail && !form.mailConnectionIds.length) {
      return fail("请选择内置浏览器或一个已连接的邮箱");
    }
    await prepare(() => input.api.agentTasks.prepareMailScheduleLoop({
      goal: form.goal.trim(), directions, ...mailSourceInput(form),
      pollIntervalMinutes: form.pollIntervalMinutes, validDays: form.validDays,
    }));
  }
  return { ...task, form, review };
}
