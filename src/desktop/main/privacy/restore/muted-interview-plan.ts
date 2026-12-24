import { recordId } from "../../../../privacy/restore-data.js";
import { RestoreSelection, type RestorePart } from "./restore-plan.js";

/** Interviews the user wants no automatic reminders for. */
export const planMutedInterviewRestore: RestorePart = async (input) => {
  const { syncStore } = input.targets;
  const here = new Set(syncStore.listEntities("interview_round")
    .filter((entity) => entity.operation !== "delete").map((entity) => entity.entityId));
  const inFile = new Set((input.content.business.get("interview_round") ?? []).map(({ id }) => id));
  const selection = new RestoreSelection<{ id: string }>("reminder_off");
  for (const value of input.content.mutedInterviews) {
    selection.add(() => {
      const id = recordId(value);
      return inFile.has(id) || here.has(id) ? { id } : undefined;
    }, ({ id }) => here.has(id));
  }
  return {
    counts: [selection.count()],
    write: async () => { for (const { id } of selection.added) syncStore.muteInterview(id, true); },
  };
};
