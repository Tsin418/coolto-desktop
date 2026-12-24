import type { AgentHarnessServices } from "../agent-task/agent-harness-services.js";
import type { BrowserLeadV1 } from "../agent-task/browser-lead-types.js";
import type { JobScoutApiProvider } from "../agent-task/browser-lead-types.js";
import type {
  RecruitingPageSourceInput,
  RecruitingPageSourceResult,
} from "./recruiting-page-source.js";
import { observeRecruitingPage } from "./recruiting-page-source.js";
import { JOB_BOARDS } from "../job-search/boards/index.js";
import { chooseJobListings, type JobSourceBoards } from "./job-source-choice.js";

export interface JobScoutLeadView {
  id: string;
  source: BrowserLeadV1["source"];
  sourceKey: string;
  company: string;
  role: string;
  location: string;
  workplaceType: string | null;
  description: string;
  targetUrl: string;
  state: BrowserLeadV1["state"];
  score: number | null;
  shortlisted: boolean;
  rationale: string | null;
  /** The user turned this one down: leave it. */
  dismissedByUser?: boolean;
}

export class JobScoutController {
  public constructor(
    private readonly conversationId: string,
    private readonly services: AgentHarnessServices,
    private readonly boards?: JobSourceBoards,
  ) {}
  public recognizeRecruitingPage(
    input: RecruitingPageSourceInput,
  ): RecruitingPageSourceResult {
    return observeRecruitingPage(input);
  }

  public async fetch(input: {
    provider: JobScoutApiProvider;
    sourceKey: string;
    company: string;
    keyword?: string;
    city?: string;
    signal?: AbortSignal;
  }): Promise<{ leads: JobScoutLeadView[]; note: string }> {
    const task = await this.#runningTask();
    const active = await this.services.grants.getActive(task.id);
    if (!active.grant || active.revocation) throw new Error("Job Scout grant 不可用");
    const source = requireGrantedSource(
      active.grant.jobCriteria.sources,
      input.provider,
      input.sourceKey,
    );
    for (const host of JOB_BOARDS[input.provider].hosts(input.sourceKey)) {
      if (!active.grant.allowedDomains.some((domain) => matchesDomain(host, domain))) {
        throw new Error(`Job Scout API domain 未授权：${host}`);
      }
    }
    if (!this.boards) throw new Error("现在读不了招聘页，请稍后再试");
    const { listings, openIds, note } = await chooseJobListings(this.boards, {
      provider: input.provider, sourceKey: input.sourceKey, company: source.company,
      keyword: input.keyword ?? "", city: input.city ?? "",
    });
    input.signal?.throwIfAborted();
    await this.services.leads.ingest({
      taskId: task.id, source: input.provider, sourceKey: input.sourceKey,
      company: source.company, listings, openIds: openIds ?? "unknown",
    });
    return { leads: await this.list(false), note };
  }

  public async list(includeClosed: boolean): Promise<JobScoutLeadView[]> {
    const task = await this.#runningTask();
    const leads = await this.services.leads.list(task.id, includeClosed);
    const evaluations = await this.services.leads.latestEvaluations(task.id);
    return leads.map((lead) => {
      const evaluation = evaluations
        .find((value) => value.leadId === lead.id);
      return {
        id: lead.id, source: lead.source, sourceKey: lead.sourceKey,
        company: lead.company, role: lead.role, location: lead.location,
        workplaceType: lead.workplaceType,
        description: lead.description.slice(0, 20_000),
        targetUrl: lead.targetUrl, state: lead.state,
        score: evaluation?.score ?? null,
        shortlisted: evaluation?.shortlisted ?? false,
        rationale: evaluation?.rationale ?? null,
        ...(lead.dismissedAt ? { dismissedByUser: true } : {}),
      };
    });
  }

  public async evaluate(input: {
    leadId: string;
    score: number;
    shortlisted: boolean;
    rationale: string;
    evidenceRefs?: string[];
  }) {
    const task = await this.#runningTask();
    return this.services.leads.evaluate({
      taskId: task.id, runId: task.activeRunId!, ...input,
    });
  }

  async #runningTask() {
    const task = await this.services.tasks.findRunningByConversation(
      this.conversationId,
    );
    if (!task?.activeRunId) throw new Error("Job Scout 需要 running AgentTask");
    return task;
  }
}

function requireGrantedSource(
  value: unknown,
  provider: JobScoutApiProvider,
  sourceKey: string,
): { company: string } {
  if (!Array.isArray(value)) throw new Error("DelegationGrant 未配置 jobCriteria.sources");
  const match = value.find((item) => item && typeof item === "object" &&
    !Array.isArray(item) && item.provider === provider &&
    item.sourceKey === sourceKey);
  if (!match || typeof match !== "object" || Array.isArray(match) ||
      typeof match.company !== "string" || !match.company.trim()) {
    throw new Error(`Job Source 未授权：${provider}/${sourceKey}`);
  }
  return { company: match.company.trim() };
}

function matchesDomain(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}
