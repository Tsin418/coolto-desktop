import { randomUUID } from "node:crypto";

import type { ExperienceCreateInput } from "../api/types.js";
import type {
  CandidateDuplicateMatch,
  ExperienceImportProposal,
} from "./types.js";
import type { ImportSource } from "./import-source.js";
import { notInFile } from "./source-check.js";
import type { ProfileImportField } from "../profile/types.js";
import { normalizeImportCandidate } from "./validation.js";

export class ExperienceImportProposalStore {
  #active: ExperienceImportProposal | undefined;
  #original: Uint8Array | undefined;

  public create(
    sourceType: "text" | "file",
    inputs: ExperienceCreateInput[],
    duplicateMatches: CandidateDuplicateMatch[],
    sourceLabel?: string,
    profileFields: ProfileImportField[] = [],
    source?: ImportSource,
  ): ExperienceImportProposal {
    const id = `import-${randomUUID()}`;
    const duplicateByIndex = new Map(
      duplicateMatches.map((match) => [
        match.candidateIndex,
        match.existing,
      ]),
    );
    const candidates = inputs.map((input, index) => {
      const duplicateOf = duplicateByIndex.get(index);
      return {
        candidate: normalizeImportCandidate(
          input,
          `candidate-${index + 1}`,
        ),
        selected: duplicateOf === undefined,
        ...(duplicateOf ? { duplicateOf } : {}),
      };
    });

    const added = source ? notInFile(inputs, source.text) : [];
    this.#active = {
      id,
      sourceType,
      ...(sourceLabel ? { sourceLabel } : {}),
      candidates,
      profileFields: structuredClone(profileFields),
      ...(source?.original ? { original: source.original.state } : {}),
      ...(source?.recognized ? { recognized: true } : {}),
      ...(source?.incomplete ? { incomplete: true } : {}),
      ...(added.length ? { notInFile: added } : {}),
      createdAt: new Date().toISOString(),
    };
    this.#original = source?.original?.state === "full" ? undefined : source?.original?.content;
    return structuredClone(this.#active);
  }

  /** The file the import was made from, when it is to be kept as an original resume. */
  public originalContent(proposalId: string): Uint8Array | undefined {
    this.requireActive(proposalId);
    return this.#original;
  }

  /** A card for what is still to be retried must not offer to keep the file a second time. */
  public markOriginalKept(proposalId: string): void {
    this.requireActive(proposalId).original = "stored";
  }

  public get(proposalId: string): ExperienceImportProposal {
    if (!this.#active || this.#active.id !== proposalId) {
      throw new Error("导入 Proposal 不存在或已经失效");
    }
    return structuredClone(this.#active);
  }

  public getActive(): ExperienceImportProposal | undefined {
    return this.#active ? structuredClone(this.#active) : undefined;
  }

  public markSaved(
    proposalId: string,
    clientId: string,
    experienceId: string,
  ): void {
    const proposal = this.requireActive(proposalId);
    const proposed = proposal.candidates.find(
      ({ candidate }) => candidate.clientId === clientId,
    );
    if (!proposed) {
      throw new Error(`找不到候选经历：${clientId}`);
    }
    proposed.savedExperienceId = experienceId;
  }

  /**
   * Records what the user accepted, so a retry card after a partial failure
   * pre-ticks only what was chosen but not written: declined candidates are no
   * longer selectable and declined profile fields are listed unticked.
   */
  public recordAcceptedSelection(
    proposalId: string,
    candidateIds: Iterable<string>,
    profileFields: Iterable<string>,
  ): void {
    const proposal = this.requireActive(proposalId);
    const chosen = new Set(candidateIds);
    for (const item of proposal.candidates) {
      if (!item.savedExperienceId && !chosen.has(item.candidate.clientId)) item.selected = false;
    }
    const chosenFields = new Set(profileFields);
    proposal.profileFields = proposal.profileFields.map((field) =>
      chosenFields.has(field.field) ? field : { ...field, selectedByDefault: false });
  }

  /** Drops profile fields already written so a retry neither re-applies nor re-checks them. */
  public markProfileFieldsApplied(proposalId: string, fields: readonly string[]): void {
    const proposal = this.requireActive(proposalId);
    const applied = new Set(fields);
    proposal.profileFields = proposal.profileFields.filter((field) => !applied.has(field.field));
  }

  public clear(proposalId: string): void {
    if (this.#active?.id === proposalId) {
      this.#active = undefined;
      this.#original = undefined;
    }
  }

  private requireActive(proposalId: string): ExperienceImportProposal {
    if (!this.#active || this.#active.id !== proposalId) {
      throw new Error("导入 Proposal 不存在或已经失效");
    }
    return this.#active;
  }
}
