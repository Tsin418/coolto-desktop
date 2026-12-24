import { recordId } from "../../../../privacy/restore-data.js";
import { mutedSubject } from "../../../../tracker/deadlines.js";
import { RestoreSelection, type RestorePart } from "./restore-plan.js";

/** Interviews, offers and tasks the user wants no automatic reminders for. */
export const planMutedInterviewRestore: RestorePart = async (input) => {
  const { syncStore } = input.targets;
  const here = new Map<string, Set<string>>();
  const inFile = new Map<string, Set<string>>();
  for (const type of ["interview_round", "application", "reminder"] as const) {
    here.set(type, new Set(syncStore.listEntities(type)
      .filter((entity) => entity.operation !== "delete").map((entity) => entity.entityId)));
    inFile.set(type, new Set((input.content.business.get(type) ?? []).map(({ id }) => String(id))));
  }
  const selection = new RestoreSelection<{ id: string }>("reminder_off");
  for (const value of input.content.mutedInterviews) {
    selection.add(() => {
      const id = recordId(value);
      const { type, entityId } = mutedSubject(id);
      return inFile.get(type)!.has(entityId) || here.get(type)!.has(entityId) ? { id } : undefined;
    }, ({ id }) => {
      const { type, entityId } = mutedSubject(id);
      return here.get(type)!.has(entityId);
    });
  }
  return {
    counts: [selection.count()],
    write: async () => { for (const { id } of selection.added) syncStore.muteInterview(id, true); },
  };
};
