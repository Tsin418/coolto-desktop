import type { JdRecord } from "../../../api/types.js";
import type { PostingDelivery } from "../../../apply/apply-types.js";
import { checkedDelivery, deliveryCorrections } from "../../../apply/saved-delivery.js";
import { everyItem } from "../../../inbox-signals/saved-applications.js";
import { findDuplicateJd, type JdIdentity } from "../../../jd/duplicates.js";
import type {
  JdFormInput,
  JdLinkCounts,
  JdProposalKind,
  JdProposalResult,
  JdWriteProposal,
} from "../../../jd/library-types.js";
import { dutyLines } from "../../../jd/requirement-lines.js";
import { createUuidV7 } from "../../../sync/uuid-v7.js";
import { jobDelivery } from "../../../job-assets/job-delivery.js";
import type { SyncEntityType } from "../../../sync/types.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";
import { liveEntities } from "../sync/readable-records.js";
import { jdFormInput, normalizeJdForm, typedJobLink } from "./jd-change-mapping.js";
import type { JdSyncStore } from "./jd-sync-store.js";

type JobStore = Pick<LocalSyncStore, "getEntity" | "listEntities">;
interface StoredProposal { view: JdWriteProposal; localVersion: number | null; from?: "browser" | "search" | "pasted" | "imported" }

const JOB_CHANGED = "岗位已变化，请重新检查后再确认";
const JOB_IN_USE = "这个岗位已有投递记录，不能删除。可以改为归档，投递记录会保留。";

/** What a person does to a saved job: each change is prepared, shown, and then confirmed. */
export class JdProposalService {
  readonly #proposals = new Map<string, StoredProposal>();

  public constructor(private readonly store: JobStore, private readonly jds: JdSyncStore) {}

  /** `from` is for the host only: where a new job was taken from. */
  public async prepareCreate(input: JdFormInput, host?: "browser" | "search"): Promise<JdWriteProposal> {
    const from = host ?? input.sourceKind;
    const next = normalizeJdForm(input);
    const view = this.#add("create", null, next, await this.#duplicate(next));
    if (from) this.#proposals.get(view.id)!.from = from;
    return view;
  }

  public async prepareUpdate(jdId: string, input: JdFormInput): Promise<JdWriteProposal> {
    const jd = await this.jds.getJd(jdId);
    const next = normalizeJdForm(input);
    if (JSON.stringify(next) === JSON.stringify(normalizedCurrent(jd))) {
      throw new Error("没有需要保存的修改");
    }
    // A likeness the job already had is known to the user; only a new one is worth a question.
    const known = await this.#duplicate(jd, jd.id);
    const duplicate = await this.#duplicate(next, jd.id);
    return this.#add("update", jd, next, duplicate?.jdId === known?.jdId ? null : duplicate);
  }

  public async prepareStatus(jdId: string, archived: boolean): Promise<JdWriteProposal> {
    const jd = await this.jds.getJd(jdId);
    if ((jd.status === "archived") === archived) {
      throw new Error(archived ? "这个岗位已经归档" : "这个岗位没有归档");
    }
    return this.#add(archived ? "archive" : "restore", jd, null, null);
  }

  public async prepareDelete(jdId: string): Promise<JdWriteProposal> {
    const jd = await this.jds.getJd(jdId);
    if (this.#links(jd.id).applications) throw new Error(JOB_IN_USE);
    return this.#add("delete", jd, null, null);
  }

  /** The user typed it and pressed save: preparing and confirming are one step. */
  public async saveDelivery(jdId: string, delivery: PostingDelivery): Promise<void> {
    const jd = await this.jds.getJd(jdId);
    const posting = jobDelivery({ ...jd, delivery: null }).delivery;
    this.jds.setJdDelivery(jd.id, deliveryCorrections(checkedDelivery(delivery, jd.rawText), posting), createUuidV7());
  }

  public async saveLink(jdId: string, link: string): Promise<void> {
    const sourceUrl = typedJobLink(link);
    await this.revise(jdId, () => ({ sourceUrl }));
  }

  /** A change to a few fields that the user's click asked for; the rest of the job stays as stored. */
  public async revise(jdId: string, change: (current: JdFormInput) => Partial<JdFormInput>): Promise<{ title: string }> {
    const jd = await this.jds.getJd(jdId);
    const current = jdFormInput(jd);
    const next = change(current);
    if (Object.keys(next).length) this.jds.updateJd(jd.id, { ...current, ...next }, createUuidV7());
    return { title: jd.title };
  }

  public async execute(proposalId: string): Promise<JdProposalResult> {
    const stored = this.#proposals.get(proposalId);
    if (!stored) throw new Error("确认内容已失效，请重新检查");
    const { view } = stored;
    this.#assertCurrent(stored);
    // Taken out before the write, so a second click cannot run it again.
    this.#proposals.delete(proposalId);
    if (view.kind === "create") {
      const created = await this.jds.createJd({
        ...createInput(view.next!), sourceKind: stored.from ?? "manual", idempotencyKey: view.id,
      });
      return { jdId: created.id, title: created.title, kind: view.kind };
    }
    const jdId = view.jdId!;
    if (view.kind === "update") this.jds.updateJd(jdId, view.next!, view.id);
    else if (view.kind === "delete") this.jds.deleteJd(jdId, view.id);
    else this.jds.setJdStatus(jdId, view.kind === "archive" ? "archived" : "active", view.id);
    return { jdId, title: view.next?.title ?? view.current!.title, kind: view.kind };
  }

  #add(
    kind: JdProposalKind,
    jd: JdRecord | null,
    next: JdFormInput | null,
    duplicate: JdWriteProposal["duplicate"],
  ): JdWriteProposal {
    const view: JdWriteProposal = {
      id: createUuidV7(), kind, jdId: jd?.id ?? null, current: jd ? jdFormInput(jd) : null, next,
      duplicate, links: jd ? this.#links(jd.id) : { resumes: 0, applications: 0 },
      preparedAt: new Date().toISOString(),
    };
    const entity = jd ? this.store.getEntity("job_description", jd.id) : undefined;
    this.#proposals.set(view.id, { view, localVersion: entity?.localVersion ?? null });
    return structuredClone(view);
  }

  #assertCurrent({ view, localVersion }: StoredProposal): void {
    if (!view.jdId) return;
    const entity = this.store.getEntity("job_description", view.jdId);
    if (!entity || entity.operation === "delete" || entity.localVersion !== localVersion) {
      throw new Error(JOB_CHANGED);
    }
    if (view.kind === "delete" && this.#links(view.jdId).applications) throw new Error(JOB_IN_USE);
  }

  #links(jdId: string): JdLinkCounts {
    const linked = (type: SyncEntityType) => liveEntities(this.store, type)
      .filter((entity) => entity.payload.jdId === jdId).length;
    return { resumes: linked("resume"), applications: linked("application") };
  }

  async #duplicate(input: Omit<JdIdentity, "id">, excludeId?: string): Promise<JdWriteProposal["duplicate"]> {
    const items = await everyItem((page) => this.jds.listJds({ ...page, includeArchived: true }));
    return findDuplicateJd(input, items, excludeId);
  }
}

function normalizedCurrent(jd: JdRecord): JdFormInput {
  const current = jdFormInput(jd);
  // A job saved with only a few characters of text, or an odd link, can still be corrected.
  try { return normalizeJdForm(current); } catch { return current; }
}

function createInput(next: JdFormInput) {
  const duties = dutyLines(next.rawText);
  const requirement = (required: boolean) => (text: string) => ({
    text, category: "other", keywords: [], ...(duties.has(text) ? { v2Category: "responsibility" as const } : {}),
    importance: required ? "high" as const : "medium" as const,
    v2Importance: required ? "must_have" as const : "preferred" as const,
  });
  return {
    title: next.title, rawText: next.rawText, sourceUrl: next.sourceUrl, location: next.location,
    ...(next.company ? { company: next.company } : {}),
    requirements: [...next.required.map(requirement(true)), ...next.preferred.map(requirement(false))],
  };
}
