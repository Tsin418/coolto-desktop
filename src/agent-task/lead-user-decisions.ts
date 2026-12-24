import type { AgentHarnessStateRepository } from "./agent-harness-state-repository.js";
import type { AgentHarnessStateV1 } from "./agent-harness-state.js";
import type { BrowserLeadV1 } from "./browser-lead-types.js";

/** What the user does with a job a task found. The task may have ended long ago. */
export class LeadUserDecisions {
  public constructor(
    private readonly ownerId: string,
    private readonly repository: AgentHarnessStateRepository,
  ) {}

  public get(taskId: string, leadId: string): Promise<BrowserLeadV1> {
    return this.repository.read((state) => structuredClone(this.#lead(state, taskId, leadId)));
  }

  public setDismissed(taskId: string, leadId: string, dismissed: boolean): Promise<void> {
    return this.repository.update((state) => {
      const lead = this.#lead(state, taskId, leadId);
      if (dismissed) lead.dismissedAt ??= new Date().toISOString();
      else delete lead.dismissedAt;
    });
  }

  public setSavedJob(taskId: string, leadId: string, jdId: string): Promise<void> {
    return this.repository.update((state) => {
      this.#lead(state, taskId, leadId).savedJdId = jdId;
    });
  }

  #lead(state: AgentHarnessStateV1, taskId: string, leadId: string): BrowserLeadV1 {
    const lead = state.browserLeads.find((value) =>
      value.id === leadId && value.taskId === taskId && value.ownerId === this.ownerId);
    if (!lead) throw new Error("这个岗位已不在任务结果里，请刷新后再试");
    return lead;
  }
}
