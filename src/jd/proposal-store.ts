import { randomUUID } from "node:crypto";

import type { JdProposal, JdProposalRequirement } from "./types.js";
import type { JdDuplicate } from "./library-types.js";
import type { JdSourceKind } from "./source.js";

/** Several times what one message can reasonably hold. */
const MAX_WAITING_JOBS = 30;

type NewJob = [
  rawText: string,
  title: string,
  company: string | null,
  targetRole: string | null,
  requirements: JdProposalRequirement[],
  source?: { kind?: JdSourceKind; url?: string | null },
  more?: { location?: string | null; duplicate?: JdDuplicate | null },
];

/** The jobs of a chat the user has not decided on: one is on the card, the others wait behind it. */
export class JdProposalStore {
  #active: JdProposal | undefined;
  #waiting: JdProposal[] = [];
  /** Called with everything undecided, so that the jobs outlive the app. */
  public onChange: ((undecided: JdProposal[]) => void) | undefined;

  /** The job for the card. */
  public create(...job: NewJob): JdProposal {
    this.#active = newProposal(job);
    return this.#changed(this.#active);
  }

  /** A job for the card after the present ones, or in the place of the waiting job it corrects. */
  public wait(job: NewJob, corrects?: string): JdProposal {
    const proposal = newProposal(job);
    const place = this.#waiting.findIndex((item) => item.id === corrects);
    if (place >= 0) this.#waiting[place] = proposal;
    else if (this.#waiting.length >= MAX_WAITING_JOBS) {
      throw new Error(`已有 ${MAX_WAITING_JOBS} 个岗位在等用户确认，请先请用户处理这些，再继续准备其余岗位`);
    } else this.#waiting.push(proposal);
    return this.#changed(proposal);
  }

  /** The job to put on the card now: the one that could not be saved, or the next in line. */
  public next(): JdProposal | undefined {
    this.#active ??= this.#waiting.shift();
    return this.getActive();
  }

  public get(proposalId: string): JdProposal {
    if (!this.#active || this.#active.id !== proposalId) {
      throw new Error("JD Proposal 不存在或已经失效");
    }
    return structuredClone(this.#active);
  }

  public getActive(): JdProposal | undefined {
    return this.#active ? structuredClone(this.#active) : undefined;
  }

  public getWaiting(): JdProposal[] {
    return structuredClone(this.#waiting);
  }

  /** The undecided jobs of an earlier start of the app. */
  public restore(undecided: JdProposal[]): void {
    this.#active = undefined;
    this.#waiting = structuredClone(undecided);
  }

  public clear(proposalId: string): void {
    const waiting = this.#waiting.filter((item) => item.id !== proposalId);
    if (this.#active?.id !== proposalId && waiting.length === this.#waiting.length) return;
    if (this.#active?.id === proposalId) this.#active = undefined;
    this.#waiting = waiting;
    this.#changed();
  }

  #changed<T extends JdProposal | undefined>(proposal?: T): T {
    this.onChange?.(structuredClone([...(this.#active ? [this.#active] : []), ...this.#waiting]));
    return structuredClone(proposal) as T;
  }
}

function newProposal(
  [rawText, title, company, targetRole, requirements, source = {}, more = {}]: NewJob,
): JdProposal {
  return {
    id: `jd-proposal-${randomUUID()}`,
    rawText,
    title,
    company,
    targetRole,
    sourceKind: source.kind ?? "pasted",
    sourceUrl: source.url ?? null,
    requirements: structuredClone(requirements),
    duplicateStatus: !more.duplicate ? "none"
      : more.duplicate.reason === "same_text" ? "exact" : "similar",
    location: more.location ?? null,
    duplicate: more.duplicate ?? null,
    createdAt: new Date().toISOString(),
  };
}
