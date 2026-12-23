import type { ExperienceProposalService } from "../experience-library/experience-proposal-service.js";
import { toExperienceDetail } from "../experience-library/experience-sync-mapping.js";
import type { LocalEntity } from "../sync/local-sync-types.js";
import type {
  MaterialRelationCommitInput,
  MaterialRelationCommitPort,
} from "../../../material/material-proposal-service.js";

interface ExperienceEntityReader {
  getEntity(type: "experience", id: string): LocalEntity | undefined;
}

export function createExperienceMaterialRelationCommitPort(
  experienceProposals: ExperienceProposalService,
  entities: ExperienceEntityReader,
): MaterialRelationCommitPort {
  const preparedByKey = new Map<string, { proposalId: string; experienceId?: string }>();
  return {
    prepare: async (input: MaterialRelationCommitInput) => {
      const existing = preparedByKey.get(input.idempotencyKey);
      if (existing) return existing;
      const entity = entities.getEntity("experience", input.experienceId);
      if (!entity) throw new Error(`target Experience missing: ${input.experienceId}`);
      // Nothing of a deleted one is left to read.
      if (entity.operation === "delete") throw new Error("已删除经历不能修改");
      // The body lives on the current revision, not on the payload root.
      const currentContent = toExperienceDetail(entity).currentRevision?.content ?? "";
      const proposal = await experienceProposals.prepareUpdate(input.experienceId, {
        content: appendCitationBlock(currentContent, input),
        revisionSource: "import",
      });
      // prepareUpdate re-reads the entity after an await; if the body moved in
      // between, the appended content was built on a stale body.
      if (proposal.current?.content !== currentContent) {
        experienceProposals.discard(proposal.id);
        throw new Error("经历已变化，请重新检查后再确认");
      }
      const receipt = { proposalId: proposal.id, experienceId: input.experienceId };
      preparedByKey.set(input.idempotencyKey, receipt);
      return receipt;
    },
    executeMany: async (proposalIds) => experienceProposals.executeMany(proposalIds),
    discard: (proposalId) => {
      experienceProposals.discard(proposalId);
      // A discarded receipt can never execute; a retry must prepare afresh.
      for (const [key, receipt] of preparedByKey) {
        if (receipt.proposalId === proposalId) preparedByKey.delete(key);
      }
    },
  };
}

function appendCitationBlock(current: string, input: MaterialRelationCommitInput): string {
  const citations = input.citations.map((citation) => JSON.stringify(citation)).join("\n");
  const block = `【材料引用】${input.proposal.materialId}\n${citations}`;
  return current ? `${current}\n\n${block}` : block;
}
