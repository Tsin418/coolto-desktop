import { isDeepStrictEqual } from "node:util";

import type { SyncEntityType } from "../../../sync/types.js";
import { createUuidV7 } from "../../../sync/uuid-v7.js";
import type { NoticeChangedPart, NoticeUndoResult } from "../../shared/types/notices.js";
import { applicationDeleteMutations } from "../application-library/application-delete-cascade.js";
import type { ApplicationSyncStore } from "../application-library/application-sync-store.js";
import { statusTransitionTo } from "../application-library/application-status-transition.js";
import { toApplicationRecord } from "../application-library/application-sync-normalizer.js";
import type { LocalSyncStore } from "../sync/local-sync-store.js";
import type { EnqueueMutation, LocalEntity } from "../sync/local-sync-types.js";
import { liveEntities } from "../sync/readable-records.js";

type Storage = Pick<LocalSyncStore, "getEntity" | "listEntities" | "enqueueMany" | "pendingChanges">;

const CHILDREN = ["interview_round", "application_note", "reminder"] as const;
const PARTS: Partial<Record<SyncEntityType, NoticeChangedPart>> = {
  application: "application", application_status_event: "status", interview_round: "interview",
  reminder: "reminder", application_note: "note", job_description: "job",
};
/** Only the latest saves can still be taken back; the button for one is gone after seconds. */
const KEPT = 20;

interface Saved {
  applicationId: string;
  written: { before: LocalEntity | undefined; after: LocalEntity }[];
  /** What was on the application when the save was done. */
  family: Map<string, LocalEntity>;
}

/**
 * Takes back one saved notice: every record it wrote goes back to what it was, in one transaction.
 * When anything on that application changed since, nothing is touched. Kept until the app closes.
 */
export class NoticeUndo {
  readonly #saved = new Map<string, Saved>();
  readonly #running = new Map<string, Promise<NoticeUndoResult>>();

  public constructor(
    private readonly store: Storage,
    private readonly applications: Pick<ApplicationSyncStore, "atomically">,
  ) {}

  /** Called inside the transaction of a save, after its writes; the result is called once it is committed. */
  public observe(id: string): () => void {
    const written = this.store.pendingChanges();
    const own = written.find(({ after }) => after.entityType === "application")?.after.entityId
      ?? written.map(({ after }) => after.payload.applicationId).find((value) => typeof value === "string");
    if (typeof own !== "string") return () => undefined;
    const saved: Saved = { applicationId: own, written, family: this.#family(own) };
    return () => {
      this.#saved.set(id, saved);
      for (const old of [...this.#saved.keys()].slice(0, -KEPT)) this.#saved.delete(old);
    };
  }

  public has(id: string): boolean { return this.#saved.has(id); }

  /** Two presses at once are one. */
  public undo(id: string): Promise<NoticeUndoResult> {
    const running = this.#running.get(id);
    if (running) return running;
    const run = this.#undo(id).finally(() => this.#running.delete(id));
    this.#running.set(id, run);
    return run;
  }

  async #undo(id: string): Promise<NoticeUndoResult> {
    const saved = this.#saved.get(id);
    if (!saved) return { status: "gone" };
    const result = await this.applications.atomically(async (): Promise<NoticeUndoResult> => {
      const { applicationId } = saved;
      const parts = this.#changedSince(saved);
      if (parts.length) return { status: "changed", applicationId, parts };
      this.store.enqueueMany(this.#back(saved));
      const interviews = saved.written.filter(({ after }) => after.entityType === "interview_round");
      const ids = (items: typeof interviews) => items.map(({ after }) => after.entityId);
      return {
        status: "undone", applicationId,
        removed: ids(interviews.filter(({ before }) => !before)),
        restored: ids(interviews.filter(({ before }) => before)),
        revived: ids(interviews.filter(({ before, after }) =>
          before?.payload.status === "scheduled" && after.payload.status === "canceled")),
      };
    });
    if (result.status === "undone") this.#saved.delete(id);
    return result;
  }

  #family(applicationId: string): Map<string, LocalEntity> {
    const application = this.store.getEntity("application", applicationId);
    const children = CHILDREN.flatMap((type) => liveEntities(this.store, type))
      .filter((item) => item.payload.applicationId === applicationId);
    return new Map([...application ? [application] : [], ...children].map((item) => [keyOf(item), item]));
  }

  #changedSince({ applicationId, written, family }: Saved): NoticeChangedPart[] {
    const application = this.store.getEntity("application", applicationId);
    if (!application || application.operation === "delete") return ["deleted"];
    const expected = new Map([...family, ...written.map(({ after }) => [keyOf(after), after] as const)]);
    const all = new Map([...expected, ...this.#family(applicationId)]);
    const parts = [...all.values()].flatMap(({ entityType, entityId }): NoticeChangedPart[] => {
      const then = expected.get(`${entityType}\n${entityId}`);
      const now = this.store.getEntity(entityType, entityId);
      if (then && now && isDeepStrictEqual(content(then), content(now))) return [];
      const status = entityType === "application" && then?.payload.status !== now?.payload.status;
      return [status ? "status" : PARTS[entityType] ?? "application"];
    });
    return [...new Set(parts)];
  }

  /** The writes that put it back. The status history stays and gets a correction. */
  #back({ applicationId, written }: Saved): EnqueueMutation[] {
    const createdAt = new Date().toISOString();
    const application = this.store.getEntity("application", applicationId)!;
    if (written.some(({ before, after }) => !before && after.entityType === "application")) {
      const job = written.find(({ before, after }) => !before && after.entityType === "job_description"
        && !this.#namedElsewhere(after.entityId, applicationId))?.after;
      return applicationDeleteMutations(this.store, application, createUuidV7(), createdAt,
        job && this.store.getEntity("job_description", job.entityId));
    }
    return written.flatMap(({ before, after }): EnqueueMutation[] => {
      const { entityType, entityId } = after;
      if (entityType === "application_status_event") return [];
      const current = this.store.getEntity(entityType, entityId)!;
      const write = (action: EnqueueMutation["action"], payload: Record<string, unknown>): EnqueueMutation => ({
        operationId: createUuidV7(), entityType, entityId, action, expectedVersion: current.entityVersion,
        payload: action === "delete" ? {} : payload, localPayload: payload, createdAt,
      });
      if (!before) return [write("delete", current.payload)];
      if (entityType !== "application" || before.payload.status === current.payload.status) {
        return [write("update", before.payload)];
      }
      const [event, step] = statusTransitionTo(current,
        { toStatus: toApplicationRecord(before).status, correction: true });
      return [event!, { ...step!, localPayload: before.payload }];
    });
  }

  #namedElsewhere(jdId: string, applicationId: string): boolean {
    return (["application", "resume"] as const).some((type) => liveEntities(this.store, type)
      .some((item) => item.entityId !== applicationId && item.payload.jdId === jdId));
  }
}

const keyOf = ({ entityType, entityId }: LocalEntity): string => `${entityType}\n${entityId}`;

/** What counts as a change. A reminder that only came up was not changed by anybody. */
function content({ entityType, operation, payload }: LocalEntity): unknown {
  const value = JSON.parse(JSON.stringify(payload)) as Record<string, unknown>;
  if (entityType === "reminder" && (value.status === "scheduled" || value.status === "delivered")) {
    delete value.status;
    delete value.deliveredAt;
    delete value.updatedAt;
  }
  return { operation, value };
}
