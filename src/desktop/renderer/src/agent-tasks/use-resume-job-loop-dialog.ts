import { reactive, shallowRef } from "vue";

import type {
  AgentTaskProposalView,
  DesktopApi,
  JobRepositoryResume,
} from "../../../shared/types.js";
import { desktopErrorMessage } from "../chat/desktop-error-message.js";
import { translateFormat } from "../i18n/locale.js";
import { resumeHostLabel } from "../resume-workspace/resume-host-label.js";
import { useJobSources } from "./use-job-sources.js";

export function useResumeJobLoopDialog(input: {
  api: DesktopApi;
  conversationId: string;
  resume: JobRepositoryResume;
  started(taskId: string): void;
}) {
  const stage = shallowRef<"configure" | "review">("configure");
  const proposal = shallowRef<AgentTaskProposalView>();
  const busy = shallowRef(false);
  const error = shallowRef<string>();
  const sources = useJobSources(input.api);
  const form = reactive({
    goal: translateFormat("使用《{title}》寻找并投递匹配岗位", { title: resumeHostLabel(input.resume.entry.displayTitle) }),
    applicationDomains: "",
    expiryDays: 7,
  });

  async function review(): Promise<void> {
    const resumeId = input.resume.resumeId;
    if (!resumeId || !input.conversationId) return fail("当前简历或任务对话不可用");
    error.value = undefined;
    const companies = await sources.settle();
    if (!companies) return;
    busy.value = true; error.value = undefined;
    try {
      proposal.value = await input.api.agentTasks.prepareResumeJobLoop({
        conversationId: input.conversationId, goal: form.goal.trim(), resumeId,
        sources: companies.map(({ provider, sourceKey, company }) => ({ provider, sourceKey, company })),
        applicationDomains: [...new Set([...splitDomains(form.applicationDomains), ...companies.flatMap(({ applyHosts }) => applyHosts)])],
        expiresAt: new Date(Date.now() + form.expiryDays * 86_400_000).toISOString(),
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
  return { stage, proposal, busy, error, form, sources, review, start, edit };
}

function splitDomains(value: string): string[] {
  return [...new Set(value.split(/[\s,，;；]+/u).map((item) => item.trim()).filter(Boolean))];
}
