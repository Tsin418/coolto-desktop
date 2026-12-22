import type {
  ExperienceExecutionResult,
  ExperienceProposalKind,
  ExperienceProposalSnapshot,
  ExperienceWriteProposal,
} from "../../../experience/maintenance-types.js";
import { createUuidV7 } from "../../../sync/uuid-v7.js";
import { assertAssetCapacity, countLiveAssets } from "../asset-capacity.js";
import type { LocalEntity } from "../sync/local-sync-types.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";
import { liveEntities } from "../sync/readable-records.js";
import type {
  ExperienceExecution,
  ExperienceMutationExecutor,
} from "./experience-mutation-executor.js";

const EXPERIENCE_CHANGED = "经历已变化，请重新检查后再确认";

interface StoredProposal {
  view: ExperienceWriteProposal;
  execution: ExperienceExecution;
}

export class ExperienceProposalRegistry {
  readonly #proposals = new Map<string, StoredProposal>();

  public constructor(
    private readonly local: LocalSyncStore,
    private readonly executor: ExperienceMutationExecutor,
  ) {}

  public add(
    kind: ExperienceProposalKind,
    entity: LocalEntity,
    current: ExperienceProposalSnapshot,
    next: ExperienceProposalSnapshot | null,
    execution: ExperienceExecution,
    errorCode: string | null = null,
  ): ExperienceWriteProposal {
    const view = {
      id: createUuidV7(),
      kind,
      experienceId: entity.entityId,
      expectedEntityVersion: entity.entityVersion,
      expectedLocalVersion: entity.localVersion,
      current,
      next,
      errorCode,
      preparedAt: new Date().toISOString(),
    };
    this.#assertCapacity([view]);
    this.#proposals.set(view.id, { view, execution });
    return structuredClone(view);
  }

  public addCreate(
    experienceId: string,
    next: ExperienceProposalSnapshot,
    execution: ExperienceExecution,
  ): ExperienceWriteProposal {
    const view: ExperienceWriteProposal = {
      id: createUuidV7(),
      kind: "create",
      experienceId,
      expectedEntityVersion: null,
      expectedLocalVersion: null,
      current: null,
      next,
      errorCode: null,
      preparedAt: new Date().toISOString(),
    };
    this.#proposals.set(view.id, { view, execution });
    return structuredClone(view);
  }

  public execute(proposalId: string): ExperienceExecutionResult {
    const stored = this.#required(proposalId);
    this.#assertCurrent(stored);
    this.#assertCapacity([stored.view]);
    const result = this.executor.execute(stored.execution);
    this.#proposals.delete(proposalId);
    return result;
  }

  public executeMany(proposalIds: readonly string[]): ExperienceExecutionResult[] {
    if (!proposalIds.length || new Set(proposalIds).size !== proposalIds.length) {
      throw new Error("经历批量确认内容无效");
    }
    const stored = proposalIds.map((id) => this.#required(id));
    // Versions are checked before the single atomic write, so two proposals built from
    // the same Experience version would both pass and the later one would overwrite the
    // earlier. Reject the whole batch instead; each one can still be re-checked on its own.
    if (new Set(stored.map((item) => item.view.experienceId)).size !== stored.length) {
      throw new Error(EXPERIENCE_CHANGED);
    }
    stored.forEach((item) => this.#assertCurrent(item));
    this.#assertCapacity(stored.map((item) => item.view));
    const results = this.executor.executeMany(stored.map((item) => item.execution));
    proposalIds.forEach((id) => this.#proposals.delete(id));
    return results;
  }

  #required(proposalId: string): StoredProposal {
    const stored = this.#proposals.get(proposalId);
    if (!stored) throw new Error("确认内容已失效，请重新检查");
    return stored;
  }

  #assertCurrent(stored: StoredProposal): void {
    const current = this.local.getEntity("experience", stored.view.experienceId);
    const createDrift = stored.view.kind === "create" && Boolean(current);
    const updateDrift = stored.view.kind !== "create" && (
      !current
      || current.localVersion !== stored.view.expectedLocalVersion
      || current.entityVersion !== stored.view.expectedEntityVersion
    );
    if (createDrift || updateDrift) {
      throw new Error(EXPERIENCE_CHANGED);
    }
  }

  // The cap is checked again at confirm time: proposals prepared below it (several
  // creates, or a restore) must not together push active experiences past it.
  #assertCapacity(views: readonly ExperienceWriteProposal[]): void {
    const added = views.reduce((sum, view) => sum + activeDelta(view), 0);
    if (added <= 0) return;
    const live = countLiveAssets(liveEntities(this.local, "experience"));
    // assertAssetCapacity refuses count >= max; the batch needs live + added <= max.
    assertAssetCapacity("experience", live + added - 1);
  }

  public discard(proposalId: string): void {
    this.#proposals.delete(proposalId);
  }
}

/** How many active experiences confirming this proposal adds (negative frees room). */
function activeDelta(view: ExperienceWriteProposal): number {
  // Accepting the server copy resolves a sync issue; it is never refused for room.
  if (view.kind === "accept_server") return 0;
  // Save-as-new keeps the source row, so only the new copy counts.
  const before = view.kind === "save_as_new" ? false : view.current?.status === "active";
  const after = view.next?.status === "active";
  return Number(after) - Number(before);
}
