import type {
  ExperienceCategory,
  ExperienceCreateInput,
  ExperienceSummary,
} from "../api/types.js";
import type { ProfileImportField } from "../profile/types.js";
import type { ImportOriginalState } from "./import-source.js";
import type { NotInFile } from "./source-check.js";

export interface ExperienceImportCandidate
  extends ExperienceCreateInput {
  clientId: string;
  category: ExperienceCategory;
  tags: string[];
}

export interface DuplicateExperience {
  id: string;
  title: string;
}

export interface ProposedExperience {
  candidate: ExperienceImportCandidate;
  selected: boolean;
  duplicateOf?: DuplicateExperience;
  savedExperienceId?: string;
}

export interface ExperienceImportProposal {
  id: string;
  sourceType: "text" | "file";
  sourceLabel?: string;
  candidates: ProposedExperience[];
  profileFields: ProfileImportField[];
  /** What becomes of the file itself; absent when it is no resume. */
  original?: ImportOriginalState;
  /** The text was recognized from pictures, or some of it could not be. */
  recognized?: boolean;
  incomplete?: boolean;
  /** Numbers and dates that the file does not hold, for each experience that has some. */
  notInFile?: NotInFile[];
  createdAt: string;
}

export interface CandidateDuplicateMatch {
  candidateIndex: number;
  existing: Pick<ExperienceSummary, "id" | "title">;
}
