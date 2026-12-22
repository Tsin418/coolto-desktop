import { createUuidV7 } from "../../../sync/uuid-v7.js";
import { assertApplicationTransition } from "../../../tracker/application-status.js";
import type {
  ApplicationCreateInput,
  ApplicationDuplicateWarning,
  ApplicationRecord,
  ApplicationReferenceOptions,
  ApplicationTombstone,
  ApplicationTransitionInput,
  ApplicationUpdateInput,
  ApplicationWriteProposal,
} from "../../../tracker/types.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";
import {
  previousResume,
  resumeChoice,
  type ApplicationAssetLinks,
  type FrozenApplicationAssets,
} from "./application-assets.js";
import type { ApplicationSyncStore } from "./application-sync-store.js";
import {
  applicationVersion,
  assertApplicationVersion,
  findExistingApplicationBySubmissionKey,
  type ApplicationProposalHandle,
  type StoredApplicationProposal,
} from "./application-write-proposal-service.js";

type ProposalStorage = Pick<LocalSyncStore, "getEntity">;
type ChosenAssets = {
  jd: NonNullable<FrozenApplicationAssets["jd"]>;
  resume: NonNullable<FrozenApplicationAssets["resume"]>;
};

export class ApplicationProposalService {
  readonly #proposals = new Map<string, StoredApplicationProposal>();
  readonly #executing = new Set<string>();

  public constructor(
    private readonly local: ProposalStorage,
    private readonly applications: ApplicationSyncStore,
  ) {}

  public references(): Promise<ApplicationReferenceOptions> {
    return this.applications.listReferenceOptions();
  }

  /** `sent`: what a submission really used, when the job or resume was edited or deleted since. */
  public async prepareCreate(
    input: ApplicationCreateInput,
    sent?: ApplicationAssetLinks,
  ): Promise<ApplicationWriteProposal> {
    await this.applications.listReferenceOptions();
    const assets = chosen(await this.applications.assets.freeze(input, sent));
    const { jd, resume } = assets;
    const view = this.#view("create", input, assets, await this.#duplicate(assets));
    this.#proposals.set(view.id, {
      view,
      assets,
      sent,
      create: structuredClone({
        ...input,
        jdId: jd.id,
        resumeId: resume.file ? null : resume.id,
        resumeFileId: resume.file ? resume.id : null,
        jdTitleSnapshot: jd.title,
        resumeTitleSnapshot: resume.title,
        resumeContentHashSnapshot: sent?.resumeContentHashSnapshot ?? resume.contentHash,
        idempotencyKey: view.id,
      }),
    });
    return structuredClone({
      ...view,
      resumeContentHashSnapshot: sent?.resumeContentHashSnapshot ?? view.resumeContentHashSnapshot,
    });
  }

  public async prepareUpdate(
    applicationId: string,
    input: ApplicationUpdateInput,
  ): Promise<ApplicationWriteProposal> {
    const current = await this.applications.getApplication(applicationId);
    const baseline = this.#baseline(applicationId);
    const assets = chosen(await this.applications.assets.freeze(input, current));
    const { resumeId, resumeFileId } = resumeChoice(input, current);
    // The same Resume keeps the fingerprint it was sent with.
    const kept = resumeId === current.resumeId && resumeFileId === (current.resumeFileId ?? null);
    const frozen = kept ? current.resumeContentHashSnapshot : assets.resume.contentHash;
    const view = this.#view("relation_correction", input, assets,
      await this.#duplicate(assets, applicationId), current);
    this.#proposals.set(view.id, {
      view,
      ...baseline,
      assets,
      update: structuredClone({ ...input, resumeFileId, resumeContentHashSnapshot: frozen }),
    });
    return structuredClone({
      ...view, resumeContentHashSnapshot: frozen ?? view.resumeContentHashSnapshot,
    });
  }

  public async prepareTransition(
    applicationId: string,
    input: ApplicationTransitionInput,
  ): Promise<ApplicationProposalHandle> {
    const current = await this.applications.getApplication(applicationId);
    assertApplicationTransition(current.status, input);
    const baseline = this.#baseline(applicationId);
    const assets = await this.applications.assets.freeze(current, current);
    return this.#store({ ...baseline, assets, transition: structuredClone(input) });
  }

  public async prepareDelete(applicationId: string): Promise<ApplicationProposalHandle> {
    const current = await this.applications.getApplication(applicationId);
    const baseline = this.#baseline(applicationId);
    const assets = await this.applications.assets.freeze(current, current);
    return this.#store({ ...baseline, assets, delete: true });
  }

  /** Receipt recovery uses the frozen intent key and Resume hash after restart. */
  public findExistingBySubmissionKey(input: {
    dedupeKey: string;
    jdId: string;
    resumeId: string;
    resumeContentHash: string;
  }): Promise<ApplicationRecord | undefined> {
    return findExistingApplicationBySubmissionKey(this.applications, input);
  }

  public async execute(
    proposalId: string,
  ): Promise<ApplicationRecord | ApplicationTombstone> {
    const proposal = this.#proposals.get(proposalId);
    if (!proposal) throw new Error("确认内容已失效，请重新检查");
    if (this.#executing.has(proposalId)) {
      throw new Error("这项确认正在执行，请稍候");
    }
    this.#executing.add(proposalId);
    try {
      const result = await this.#write(proposal);
      this.#proposals.delete(proposalId);
      return result;
    } finally {
      this.#executing.delete(proposalId);
    }
  }

  async #write(
    proposal: StoredApplicationProposal,
  ): Promise<ApplicationRecord | ApplicationTombstone> {
    const { assets } = this.applications;
    if ("create" in proposal) {
      await assets.assertUnchanged(proposal.assets, proposal.create, proposal.sent);
      return this.applications.createApplication({
        ...proposal.create, idempotencyKey: proposal.view.id,
      }, proposal.sent);
    }
    const { applicationId, view } = proposal;
    const current = await this.applications.getApplication(applicationId);
    this.#assertVersion(proposal);
    await assets.assertUnchanged(
      proposal.assets, "update" in proposal ? proposal.update : current, current,
    );
    // Reading the files took time; nothing may have been saved in between.
    this.#assertVersion(proposal);
    if ("update" in proposal) {
      return this.applications.updateApplication(applicationId, proposal.update, view.id);
    }
    return "transition" in proposal
      ? this.applications.transitionApplication(applicationId, proposal.transition, view.id)
      : this.applications.deleteApplication(applicationId, view.id);
  }

  #store(
    value: Omit<Extract<StoredApplicationProposal, { transition: unknown }>, "view">
      | Omit<Extract<StoredApplicationProposal, { delete: true }>, "view">,
  ): ApplicationProposalHandle {
    const view = { id: createUuidV7() };
    this.#proposals.set(view.id, { ...value, view });
    return { ...view };
  }

  /** Raw store versions: the same values assertApplicationVersion reads. */
  #baseline(applicationId: string) {
    const { entityVersion, localVersion } = applicationVersion(this.local, applicationId);
    return { applicationId, expectedVersion: entityVersion, expectedLocalVersion: localVersion };
  }

  #assertVersion(value: {
    applicationId: string; expectedVersion: number; expectedLocalVersion: number;
  }): void {
    assertApplicationVersion(
      this.local, value.applicationId, value.expectedVersion, value.expectedLocalVersion,
    );
  }

  async #duplicate(
    { jd, resume }: ChosenAssets,
    excludeId?: string,
  ): Promise<ApplicationDuplicateWarning | null> {
    const page = await this.applications.listApplications({ jdId: jd.id, limit: 500 });
    const matches = page.items.filter((item) => item.id !== excludeId &&
      (resume.file ? item.resumeFileId : item.resumeId) === resume.id);
    const latest = [...matches].sort((left, right) =>
      applicationTime(right).localeCompare(applicationTime(left)),
    )[0];
    return latest
      ? { count: matches.length, latestStatus: latest.status, latestAppliedAt: latest.appliedAt }
      : null;
  }

  #view(
    kind: ApplicationWriteProposal["kind"],
    input: Pick<ApplicationCreateInput, "companyName" | "roleName">,
    { jd, resume }: ChosenAssets,
    duplicate: ApplicationDuplicateWarning | null,
    current?: ApplicationRecord,
  ): ApplicationWriteProposal {
    return {
      id: createUuidV7(),
      kind,
      applicationId: current?.id ?? null,
      companyName: input.companyName.trim(),
      roleName: input.roleName.trim(),
      jd: this.applications.assets.jdReference(jd),
      resume: { id: resume.id, title: resume.title, ...(resume.file ? { file: true } : {}) },
      previousJd: current ? this.applications.assets.previousJd(current) : null,
      previousResume: current ? previousResume(current) : null,
      resumeContentHashSnapshot: resume.contentHash ?? "",
      duplicate,
      preparedAt: new Date().toISOString(),
    };
  }
}

function chosen({ jd, resume }: FrozenApplicationAssets): ChosenAssets {
  if (!jd) throw new Error("请选择投递 JD");
  if (!resume) throw new Error("请选择实际投递的 Resume");
  return { jd, resume };
}

function applicationTime(value: ApplicationRecord): string {
  return value.appliedAt ?? value.createdAt;
}
