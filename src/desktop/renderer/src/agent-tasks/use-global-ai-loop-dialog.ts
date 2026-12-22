import { reactive, shallowRef } from "vue";
import type {
  AgentTaskProposalView, DesktopApi, MailConnectionView,
} from "../../../shared/types.js";
import { desktopErrorMessage } from "../chat/desktop-error-message.js";
import { translate } from "../i18n/locale.js";
import { initialMailSource, mailSourceInput } from "./mail-source.js";

export function useGlobalAiLoopDialog(input: {
  api: DesktopApi; conversationId: string; connections: MailConnectionView[];
  kind: "strategy" | "risk"; started(taskId: string): void;
}) {
  const stage = shallowRef<"configure" | "review">("configure");
  const proposal = shallowRef<AgentTaskProposalView>();
  const busy = shallowRef(false);
  const error = shallowRef<string>();
  const form = reactive({
    goal: translate(input.kind === "strategy"
      ? "复盘我的投递数据，提出下一阶段可确认的求职策略"
      : "识别求职邮件中的截止日期、待办与风险，并生成确认项"),
    reviewIntervalDays: 7, ...initialMailSource(input.connections),
    pollIntervalMinutes: 15, expiryDays: 30,
  });
  async function review(): Promise<void> {
    if (!input.conversationId) return fail("当前任务对话不可用");
    if (input.kind === "risk" && !form.browserWebmail && !form.mailConnectionIds.length) {
      return fail("请选择内置浏览器或一个已连接的邮箱");
    }
    busy.value = true; error.value = undefined;
    try {
      const common = {
        conversationId: input.conversationId, goal: form.goal.trim(),
        expiresAt: new Date(Date.now() + form.expiryDays * 86_400_000).toISOString(),
      };
      proposal.value = input.kind === "strategy"
        ? await input.api.agentTasks.prepareStrategyLoop({
            ...common, reviewIntervalDays: form.reviewIntervalDays,
          })
        : await input.api.agentTasks.prepareRiskDeadlineLoop({
            ...common, directions: ["received"], ...mailSourceInput(form),
            pollIntervalMinutes: form.pollIntervalMinutes,
          });
      stage.value = "review";
    } catch (cause) { error.value = desktopErrorMessage(cause); }
    finally { busy.value = false; }
  }
  async function start(): Promise<void> {
    if (!proposal.value) return;
    busy.value = true; error.value = undefined;
    try {
      const detail = await input.api.agentTasks.executeProposal(proposal.value.id);
      input.started(detail.task.id);
    } catch (cause) { error.value = desktopErrorMessage(cause); }
    finally { busy.value = false; }
  }
  function edit(): void { stage.value = "configure"; proposal.value = undefined; }
  function fail(message: string): void { error.value = message; }
  return { stage, proposal, busy, error, form, review, start, edit };
}
