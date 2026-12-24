import { createUuidV7 } from "../../../sync/uuid-v7.js";
import type { ApplicationHistory } from "../../../tracker/types.js";
import type { EnqueueMutation, LocalEntity } from "../sync/local-sync-types.js";
import { interviewWritePayload, localInterview } from "../tracker/interview-sync-mapping.js";
import { localNote, noteWritePayload } from "../tracker/note-sync-mapping.js";
import { statusTransitionTo } from "./application-status-transition.js";

/**
 * The writes that follow the creation of an application which already has a history. They go into
 * its transaction: a kill or a full disk between them would leave a record that says "applied" and
 * that a second import leaves out as saved already.
 */
export function historyMutations(
  created: LocalEntity, { status, interview, note }: ApplicationHistory, occurredAt: string | null, now: string,
): EnqueueMutation[] {
  const applicationId = created.entityId;
  const mutations = status === "applied" ? [] : statusTransitionTo(created, { toStatus: status, occurredAt: occurredAt ?? now, reason: null });
  const child = (entityType: "interview_round" | "application_note",
    make: (id: string) => Pick<EnqueueMutation, "payload" | "localPayload">) => {
    const id = createUuidV7();
    mutations.push({
      operationId: createUuidV7(), entityType, entityId: id, action: "create", expectedVersion: null,
      createdAt: now, ...make(id),
    });
  };
  if (interview) child("interview_round", (id) => ({
    payload: interviewWritePayload(applicationId, interview),
    localPayload: localInterview(id, applicationId, interview, now),
  }));
  if (note.trim()) child("application_note", (id) => {
    const value = { noteType: "general" as const, content: note };
    return { payload: noteWritePayload(applicationId, value), localPayload: localNote(id, applicationId, value, now) };
  });
  return mutations;
}
