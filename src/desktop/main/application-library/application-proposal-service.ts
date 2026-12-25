import { createUuidV7 } from "../../../sync/uuid-v7.js";
import { assertApplicationTransition } from "../../../tracker/application-status.js";
import type {
  ApplicationCreateInput,
  ApplicationDeleteHandle,
  ApplicationRecord,
  ApplicationReferenceOptions,
  ApplicationTombstone,
  ApplicationTransitionInput,
  ApplicationUpdateInput,
  ApplicationWriteProposal,
} from "../../../tracker/types.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";
import { resumeChoice, type ApplicationAssetLinks } from "./application-assets.js";
import { newApplicationJob } from "./application-new-job.js";
import { applicationDuplicate, applicationProposalView } from "./application-proposal-view.js";
import type { ApplicationSyncStore } from "./application-sync-store.js";
import {
  applicationVersion,
  assertApplicationVersion,
  findExistingApplicationBySubmissionKey,
  type ApplicationProposalHandle,
  type StoredApplicationProposal,
} from "./application-write-proposal-service.js";

type ProposalStorage = Pick<LocalSyncStore, "getEntity">;

export class ApplicationProposalService {
  readonly #proposals = new Map<string, StoredApplicationProposal>();
  readonly #executing = new Set<string>();

  public constructor(
    private readonly local: ProposalStorage,
    private readonly applications: ApplicationSyncStore,
    /** True when the user has written something for a job that is kept outside of it. */
    private readonly wroteFor: (jdId: string) => Promise<boolean> = async () => false,
  ) {}

  public references(): Promise<ApplicationReferenceOptions> {
    return this.applications.listReferenceOptions();
  }

  /**
   * Company and role are enough: without a saved job of that name one is created together with
   * the application, its description still to be added. `sent`: what a submission really used,
   * when the job or resume was edited or deleted since.
   */
  public async prepareCreate(
    input: ApplicationCreateInput,
    sent?: ApplicationAssetLinks,
  ): Promise<ApplicationWriteProposal> {
    if (!input.companyName.trim() || !input.roleName.trim()) throw new Error("请填写公司和岗位");
    const { applications } = this;
    const jdId = input.jdId || applications.assets.savedJob(input) || null;
    const assets = await applications.assets.freeze({ ...input, jdId }, sent);
    const job = assets.jd ? undefined : newApplicationJob(input);
    const view = applicationProposalView(applications, {
      kind: "create", input, assets, job, duplicate: await applicationDuplicate(applications, assets),
    });
    const { resume } = assets;
    const resumeContentHashSnapshot = sent?.resumeContentHashSnapshot ?? resume?.contentHash ?? null;
    this.#proposals.set(view.id, {
      view,
      assets,
      sent,
      job,
      create: structuredClone({
        ...input,
        jdId: assets.jd?.id ?? null,
        resumeId: resume && !resume.file ? resume.id : null,
        resumeFileId: resume?.file ? resume.id : null,
        jdTitleSnapshot: assets.jd?.title ?? job!.input.title,
        resumeTitleSnapshot: resume?.title ?? null,
        resumeContentHashSnapshot,
        idempotencyKey: view.id,
      }),
    });
    return structuredClone({ ...view, resumeContentHashSnapshot: resumeContentHashSnapshot ?? "" });
  }

  public async prepareUpdate(
    applicationId: string,
    input: ApplicationUpdateInput,
  ): Promise<ApplicationWriteProposal> {
    const current = await this.applications.getApplication(applicationId);
    const baseline = this.#baseline(applicationId);
    // One that never named a job stays editable; a job cannot be taken away from an application.
    if (current.jdId && !input.jdId) throw new Error("请选择投递的岗位");
    const assets = await this.applications.assets.freeze(input, current);
    const { resumeId, resumeFileId } = resumeChoice(input, current);
    // The same Resume keeps the fingerprint it was sent with.
    const kept = resumeId === current.resumeId && resumeFileId === (current.resumeFileId ?? null);
    const frozen = kept ? current.resumeContentHashSnapshot : assets.resume?.contentHash ?? null;
    const moved = !kept || (input.jdId ?? null) !== current.jdId;
    const view = applicationProposalView(this.applications, {
      kind: "relation_correction", input, assets, current,
      duplicate: moved ? await applicationDuplicate(this.applications, assets, applicationId) : null,
    });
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

  /**
   * `job`: a job created with the application that would be deleted too; the user is told. One with a
   * message the user wrote for it stays, as the message would go with it. `brought`: see `companionJob`.
   */
  public async prepareDelete(applicationId: string, brought?: string): Promise<ApplicationDeleteHandle> {
    const current = await this.applications.getApplication(applicationId);
    const baseline = this.#baseline(applicationId);
    const assets = await this.applications.assets.freeze(current, current);
    const alone = this.applications.jobGoingWith(applicationId, brought);
    const wrote = alone && await this.wroteFor(alone.id).catch(() => undefined);
    const job = wrote === false ? alone : undefined;
    return {
      ...this.#store({ ...baseline, assets, delete: true, withJob: job?.id }),
      ...job ? { job: { title: job.title, company: job.company } } : {},
      ...wrote ? { keptJob: true as const } : {},
    };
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
      const { create, sent } = proposal;
      await assets.assertUnchanged(proposal.assets, create, sent);
      // The job may have been saved while the user was looking at the review.
      const saved = proposal.job && assets.savedJob(create);
      const job = saved ? undefined : proposal.job;
      return this.applications.createApplication(
        { ...create, jdId: saved ?? job?.id ?? create.jdId ?? null }, sent, job);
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
      : this.applications.deleteApplication(applicationId, view.id, proposal.withJob);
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
}
