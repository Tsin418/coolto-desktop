import type { ApplyDraft } from "../../../../apply/apply-types.js";
import { savedApplyDraft } from "../../../../apply/saved-apply-draft.js";
import { RestoreSelection, type RestorePart } from "./restore-plan.js";

/** What the user wrote for applying. Texts for a job that already has some here stay as they are. */
export const planApplyDraftRestore: RestorePart = async (input) => {
  const { applyDrafts } = input.targets;
  const taken = new Set((await applyDrafts.all()).map((draft) => draft.jdId));
  const selection = new RestoreSelection<{ id: string; draft: ApplyDraft }>("apply_draft");
  for (const value of input.content.applyDrafts) {
    selection.add(() => {
      const draft = savedApplyDraft(value);
      if (!draft) throw new Error("投递文字无效");
      return { id: draft.jdId, draft };
    }, ({ id }) => taken.has(id));
  }
  return {
    counts: [selection.count()],
    write: async () => {
      // An original resume got a new id when it was restored.
      const drafts = selection.added.map(({ draft }) => ({
        ...draft, resume: draft.resume?.kind === "file"
          ? { kind: "file" as const, id: input.deliveryFileIds.get(draft.resume.id) ?? draft.resume.id } : draft.resume,
      }));
      if (drafts.length) await applyDrafts.putAll(drafts);
    },
  };
};
