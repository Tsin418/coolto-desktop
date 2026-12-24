import type { AnswerVaultStore } from "../../../../agent-task/answer-vault-store.js";
import type { DeliveryResumeFileRepository } from "../../../../delivery-resume-files/file-repository.js";
import type { MaterialHostPort } from "../../../../material/material-host-contract.js";
import type { MaterialRepository } from "../../../../material/material-repository.js";
import type { RestoreContent } from "../../../../privacy/restore-content.js";
import type { RestoreCount, RestoreKind } from "../../../shared/types/data-restore.js";
import type { ApplyDraftStore } from "../../apply/apply-draft-store.js";
import type { FollowedCompanyRecords } from "../../job-search/followed-company-records.js";
import type { ResumeDraftFileRepository } from "../../resume-drafts/draft-file-repository.js";
import type { LocalSyncStore } from "../../sync/local-sync-store.js";

/** The stores of the signed-in local user. Every restored record goes through one of them. */
export interface RestoreTargets {
  ownerId: string;
  apiBaseUrl: string;
  syncStore: LocalSyncStore;
  drafts: ResumeDraftFileRepository;
  deliveryFiles: DeliveryResumeFileRepository;
  material: Pick<MaterialHostPort, "restorePackage"> & Pick<MaterialRepository, "list">;
  answers: AnswerVaultStore;
  applyDrafts: Pick<ApplyDraftStore, "all" | "putAll">;
  followedCompanies: Pick<FollowedCompanyRecords, "all" | "addAll" | "settings" | "addSettings">;
}

export interface RestoreInput {
  content: RestoreContent;
  exportedAt: string;
  targets: RestoreTargets;
  /** Ids an original resume got when it was stored here, by its id in the export. */
  deliveryFileIds: Map<string, string>;
}

/** What one part of the restore would do to the workspace as it is right now. */
export interface RestorePlan {
  counts: RestoreCount[];
  write(): Promise<void>;
}

export type RestorePart = (input: RestoreInput) => Promise<RestorePlan>;

/** Sorts records into new, already here and unreadable, keeping each id once. */
export class RestoreSelection<T extends { id: string }> {
  public readonly added: T[] = [];
  readonly #seen = new Set<string>();
  #existing = 0;
  #invalid = 0;
  #noRoom = 0;

  public constructor(private readonly kind: RestoreKind, private readonly room = Infinity) {}

  /** `read` throws for a record that is not valid, and returns nothing for one nobody misses. */
  public add(read: () => T | undefined, exists: (item: T) => boolean): void {
    try {
      const item = read();
      if (!item) return;
      if (this.#seen.has(item.id)) throw new Error("记录重复");
      this.#seen.add(item.id);
      if (exists(item)) this.#existing += 1;
      else if (this.added.length >= this.room) this.#noRoom += 1;
      else this.added.push(item);
    } catch {
      this.#invalid += 1;
    }
  }

  /** The store itself refuses the item. */
  public reject(item: T): void {
    this.added.splice(this.added.indexOf(item), 1);
    this.#invalid += 1;
  }

  public count(): RestoreCount {
    return {
      kind: this.kind, added: this.added.length, existing: this.#existing,
      invalid: this.#invalid, noRoom: this.#noRoom,
    };
  }
}

const BUSINESS_KINDS: ReadonlyArray<readonly [string, RestoreKind]> = [
  ["user_profile", "profile"], ["user_preference", "preference"], ["experience", "experience"], ["jd", "jd"],
  ["resume", "resume"], ["application", "application"], ["interview_round", "interview"],
  ["application_note", "note"], ["reminder", "reminder"],
];

/** What the file holds, for when there is no open workspace to compare it with. */
export function recordCounts(content: RestoreContent): RestoreCount[] {
  const sizes: Array<readonly [RestoreKind, number]> = [
    ...BUSINESS_KINDS.map(([source, kind]) => [kind, content.business.get(source)?.length ?? 0] as const),
    ["draft", content.drafts.length], ["conversation", content.conversations.length],
    ["material", content.materials.length], ["delivery_file", content.deliveryFiles.length],
    ["answer", content.answers.length], ["apply_draft", content.applyDrafts.length],
    ["followed_company", content.followedCompanies.length], ["job_search", content.jobSearch.length],
    ["reminder_off", content.mutedInterviews.length],
  ];
  return sizes.filter(([, added]) => added > 0)
    .map(([kind, added]) => ({ kind, added, existing: 0, invalid: 0, noRoom: 0 }));
}
