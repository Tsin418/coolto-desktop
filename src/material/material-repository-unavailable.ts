import type { MaterialApprovalJournal } from "./material-proposal-journal.js";
import type { MaterialRepository } from "./material-repository.js";

/**
 * Stands in for a repository whose content cannot be decrypted. Every operation is refused
 * with `reason` and nothing on disk is touched, while the rest of the app keeps working. Only
 * `clear` runs: it is the user's own request to delete the local data, readable or not.
 */
export function createUnavailableMaterialRepository(
  reason: string,
  clear: () => Promise<void>,
): MaterialRepository {
  const refuse = async (): Promise<never> => { throw new Error(reason); };
  const journal: MaterialApprovalJournal = {
    create: refuse,
    get: refuse,
    claim: refuse,
    setPrepared: refuse,
    setMaterialSaving: refuse,
    setMaterialSaved: refuse,
    setExecuting: refuse,
    approve: refuse,
    resetPending: refuse,
    needsUserDecision: refuse,
    reject: refuse,
    clear: refuse,
  };
  return {
    list: refuse,
    get: refuse,
    save: refuse,
    saveMany: refuse,
    update: refuse,
    compareAndSave: refuse,
    compareAndRemove: refuse,
    remove: refuse,
    clear,
    exportAll: refuse,
    proposalJournal: () => journal,
  };
}
