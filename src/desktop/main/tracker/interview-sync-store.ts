import { createUuidV7 } from "../../../sync/uuid-v7.js";
import type { InterviewInput, InterviewRound, TrackerChildTombstone } from "../../../tracker/child-types.js";
import { interviewAdvanceMutations } from "../application-library/application-status-transition.js";
import type { EnqueueMutation, LocalEntity } from "../sync/local-sync-types.js";
import { closedReminders, followedReminders, reminderMutations } from "./interview-reminder-mutations.js";
import { interviewWritePayload, localInterview, toInterview } from "./interview-sync-mapping.js";
import { readEach } from "../sync/readable-records.js";
import { liveChildren, requireLiveApplication } from "./tracker-application-scope.js";
import { requireActive, requireApplication, tombstone, type TrackerStorage } from "./tracker-store-utils.js";

export class InterviewSyncStore {
  public constructor(
    private readonly store: TrackerStorage,
    private readonly trigger: () => void,
  ) {}

  public async list(applicationId?: string): Promise<InterviewRound[]> {
    return readEach(liveChildren(this.store, "interview_round", applicationId), toInterview)
      .sort((a, b) => a.roundNumber - b.roundNumber || a.createdAt.localeCompare(b.createdAt));
  }

  public async get(id: string): Promise<InterviewRound> {
    return toInterview(this.#active(id));
  }

  /** `advance`: also moves the application on to 面试, in the same transaction. */
  public async create(
    applicationId: string,
    input: InterviewInput,
    id = createUuidV7(),
    advance = false,
  ): Promise<InterviewRound> {
    const application = requireApplication(this.store, applicationId);
    if ((await this.list(applicationId)).some((item) => item.roundNumber === input.roundNumber)) {
      throw new Error(`第 ${input.roundNumber} 轮面试已存在`);
    }
    const now = new Date().toISOString();
    const creation: EnqueueMutation = {
      operationId: createUuidV7(), entityType: "interview_round", entityId: id,
      action: "create", expectedVersion: null,
      payload: interviewWritePayload(applicationId, input),
      localPayload: localInterview(id, applicationId, input, now), createdAt: now,
    };
    const step = advance && this.store.enqueueMany ? interviewAdvanceMutations(application) : [];
    if (step.length) this.store.enqueueMany!([creation, ...step]);
    else this.store.enqueue(creation);
    return this.#finish(id);
  }

  public async update(id: string, input: InterviewInput): Promise<InterviewRound> {
    const entity = this.#active(id);
    const current = toInterview(entity);
    requireLiveApplication(this.store, current.applicationId);
    // Only a change of number is refused: a restored backup can bring back a round whose number was
    // used again, and both must stay editable.
    const duplicate = input.roundNumber !== current.roundNumber && (await this.list(current.applicationId)).find(
      (item) => item.id !== id && item.roundNumber === input.roundNumber,
    );
    if (duplicate) throw new Error(`第 ${input.roundNumber} 轮面试已存在`);
    const now = new Date().toISOString();
    const change: EnqueueMutation = {
      operationId: createUuidV7(), entityType: "interview_round", entityId: id,
      action: "update", expectedVersion: entity.entityVersion,
      payload: interviewWritePayload(current.applicationId, input, current.timezone),
      localPayload: { ...localInterview(id, current.applicationId, input, now, current),
        ...closedReminders(this.store, current, input, now) }, createdAt: now,
    };
    // Saved in one step: an interview never moves and leaves its reminders behind.
    const along = reminderMutations(this.store, current, input, now);
    if (along.length) this.store.enqueueMany!([change, ...along]);
    else this.store.enqueue(change);
    return this.#finish(id);
  }

  /** How many of the user's reminders that update would move or close. */
  public reminderEffect(current: InterviewRound, input: InterviewInput): { moved: number; closed: number } {
    const found = followedReminders(this.store, current, input, new Date().toISOString());
    const count = (change: string) => found.filter((item) => item.change === change).length;
    return { moved: count("moved"), closed: count("closed") };
  }

  public async delete(id: string): Promise<TrackerChildTombstone> {
    const entity = this.#active(id);
    requireLiveApplication(this.store, entity.payload.applicationId);
    const now = new Date().toISOString();
    this.store.enqueue({ operationId: createUuidV7(), entityType: "interview_round",
      entityId: id, action: "delete", expectedVersion: entity.entityVersion,
      payload: {}, localPayload: structuredClone(entity.payload), createdAt: now });
    this.trigger();
    return tombstone(this.store.getEntity("interview_round", id)!);
  }

  /** False once it, or the application it belongs to, was deleted. */
  public exists(id: string): boolean {
    return liveChildren(this.store, "interview_round").some((entity) => entity.entityId === id);
  }

  public raw(id: string): LocalEntity | undefined {
    return this.store.getEntity("interview_round", id);
  }

  #active(id: string): LocalEntity {
    return requireActive(this.store, "interview_round", id, "面试记录");
  }

  #finish(id: string): InterviewRound {
    this.trigger();
    return toInterview(this.store.getEntity("interview_round", id)!);
  }
}
