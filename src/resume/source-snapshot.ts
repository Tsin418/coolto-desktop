import type {
  CurrentUserReader,
  ExperienceReader,
  JdReader,
  UserProfileReader,
} from "../api/types.js";
import {
  normalizeSourceExperience,
  normalizeSourceJd,
  normalizeSourceProfile,
} from "./source-normalization.js";
import {
  RESUME_SOURCE_SNAPSHOT_SCHEMA_VERSION,
  type GeneralResumeSourceSnapshot,
  type GeneralResumeSourceSnapshotInput,
  type ResumeSourceSnapshot,
  type ResumeSourceSnapshotInput,
  type TailoredResumeSourceSnapshot,
} from "./source-types.js";
import { ResumeSourceSnapshotError } from "./source-snapshot-error.js";
import type { MissingResumePrerequisites } from "./generation-prerequisites.js";
import { deepFreeze, sha256, stableStringify } from "./stable-snapshot.js";
import {
  missingResumeContactFields,
  type ResumeContactField,
  type ResumeContactFields,
} from "./contracts/profile-contact.js";
import { experienceEvidenceEligibility } from "../experience/evidence-eligibility.js";
import { orderResumeSourceExperiences } from "./education-order.js";

export {
  ResumeSourceSnapshotError,
  type ResumeSourceSnapshotErrorCode,
} from "./source-snapshot-error.js";

export interface ResumeSourceSnapshotReaders {
  currentUser: CurrentUserReader;
  profile: UserProfileReader;
  jd: JdReader;
  experience: ExperienceReader;
}

export interface ResumeSourceSnapshotBuilderOptions {
  now?: () => Date;
}

export class ResumeSourceSnapshotBuilder {
  readonly #readers: ResumeSourceSnapshotReaders;
  readonly #now: () => Date;

  public constructor(
    readers: ResumeSourceSnapshotReaders,
    options: ResumeSourceSnapshotBuilderOptions = {},
  ) {
    this.#readers = readers;
    this.#now = options.now ?? (() => new Date());
  }

  public async build(
    input: ResumeSourceSnapshotInput,
    signal?: AbortSignal,
  ): Promise<TailoredResumeSourceSnapshot> {
    const jdId = input.jdId.trim();
    const experienceIds = input.experienceIds
      .map((value) => value.trim())
      .sort((left, right) => left.localeCompare(right));
    validateRequest(jdId, experienceIds);

    const [currentUser, profile, jd, educationIds] = await Promise.all([
      this.#readers.currentUser.getCurrentUser(signal),
      this.#readers.profile.getUserProfile(signal),
      this.#readers.jd.getJd(jdId, signal),
      this.#activeIds("education", signal),
    ]);
    const completeExperienceIds = [...new Set([...experienceIds, ...educationIds])];
    const experiences = await Promise.all(
      completeExperienceIds.map((experienceId) =>
        this.#readers.experience.getExperience(experienceId, signal),
      ),
    );
    const requestedExperienceIds = new Set(experienceIds);
    const normalizedExperiences = orderResumeSourceExperiences(
      experiences.flatMap((experience, index) => {
        const experienceId = completeExperienceIds[index] ?? "";
        try {
          return [normalizeSourceExperience(experience, experienceId)];
        } catch (error: unknown) {
          if (
            !requestedExperienceIds.has(experienceId) &&
            error instanceof ResumeSourceSnapshotError &&
            error.code === "inactive_experience"
          ) return [];
          throw error;
        }
      }),
    );
    const fingerprintPayload = {
      schemaVersion: RESUME_SOURCE_SNAPSHOT_SCHEMA_VERSION,
      evidenceSplit: "sentences-v3" as const,
      profile: normalizeSourceProfile(
        currentUser.id,
        profile,
      ),
      jd: normalizeSourceJd(jd, jdId),
      experiences: normalizedExperiences,
      template: input.template,
    };
    validateResumeContact(fingerprintPayload.profile);
    return deepFreeze({
      ...fingerprintPayload,
      capturedAt: this.#now().toISOString(),
      sourceFingerprint: sha256(stableStringify(fingerprintPayload)),
    });
  }

  public async buildGeneral(
    input: GeneralResumeSourceSnapshotInput,
    signal?: AbortSignal,
  ): Promise<GeneralResumeSourceSnapshot> {
    const experienceIds = input.experienceIds
      .map((value) => value.trim())
      .sort((left, right) => left.localeCompare(right));
    validateExperienceIds(experienceIds);
    const [currentUser, profile, educationIds] = await Promise.all([
      this.#readers.currentUser.getCurrentUser(signal),
      this.#readers.profile.getUserProfile(signal),
      this.#activeIds("education", signal),
    ]);
    const completeExperienceIds = [...new Set([...experienceIds, ...educationIds])];
    const experiences = await Promise.all(
      completeExperienceIds.map((experienceId) =>
        this.#readers.experience.getExperience(experienceId, signal),
      ),
    );
    const requestedExperienceIds = new Set(experienceIds);
    const normalizedExperiences = orderResumeSourceExperiences(
      experiences.flatMap((experience, index) => {
        const experienceId = completeExperienceIds[index] ?? "";
        try {
          return [normalizeSourceExperience(experience, experienceId)];
        } catch (error: unknown) {
          if (
            !requestedExperienceIds.has(experienceId) &&
            error instanceof ResumeSourceSnapshotError &&
            error.code === "inactive_experience"
          ) return [];
          throw error;
        }
      }),
    );
    const fingerprintPayload = {
      schemaVersion: RESUME_SOURCE_SNAPSHOT_SCHEMA_VERSION,
      evidenceSplit: "sentences-v3" as const,
      generationStrategy: "general" as const,
      profile: normalizeSourceProfile(
        currentUser.id,
        profile,
      ),
      jd: null,
      experiences: normalizedExperiences,
      template: input.template,
    };
    validateResumeContact(fingerprintPayload.profile);
    return deepFreeze({
      ...fingerprintPayload,
      capturedAt: this.#now().toISOString(),
      sourceFingerprint: sha256(stableStringify(fingerprintPayload)),
    });
  }

  /** Contact data and education are needed for every resume, whatever the JD or selection. */
  public async missingPrerequisites(signal?: AbortSignal): Promise<MissingResumePrerequisites> {
    const [profile, educationIds, allIds] = await Promise.all([
      this.#readers.profile.getUserProfile(signal),
      this.#activeIds("education", signal),
      this.#activeIds(undefined, signal),
    ]);
    return {
      contact: missingContact(profile),
      education: educationIds.length === 0,
      experiences: allIds.length <= educationIds.length,
    };
  }

  async #activeIds(category: "education" | undefined, signal?: AbortSignal): Promise<string[]> {
    const ids = new Set<string>();
    const cursors = new Set<string>();
    let cursor: string | undefined;
    do {
      const page = await this.#readers.experience.searchExperiences(
        { ...(category ? { category } : {}), status: "active", limit: 100, ...(cursor ? { cursor } : {}) },
        signal,
      );
      for (const experience of page.items) {
        if (
          (!category || experience.category === category) &&
          experienceEvidenceEligibility(experience).eligible
        ) ids.add(experience.id);
      }
      cursor = page.nextCursor ?? undefined;
      if (cursor && cursors.has(cursor)) break;
      if (cursor) cursors.add(cursor);
    } while (cursor);
    return [...ids].sort((left, right) => left.localeCompare(right));
  }
}

type RequiredContact = Pick<ResumeContactFields, "fullName" | "phone" | "contactEmail">;

function missingContact({ fullName, phone, contactEmail }: RequiredContact): ResumeContactField[] {
  return missingResumeContactFields({
    fullName, phone, contactEmail,
    location: null, linkedinUrl: null, githubUrl: null, personalWebsite: null,
  });
}

function validateResumeContact(profile: RequiredContact): void {
  const missing = missingContact(profile);
  if (missing.length) throw new ResumeSourceSnapshotError(
    "missing_required_profile_fields",
    `Resume generation requires: ${missing.join(", ")}.`,
  );
}

function validateRequest(jdId: string, experienceIds: readonly string[]): void {
  if (!jdId) {
    throw new ResumeSourceSnapshotError(
      "invalid_snapshot_request",
      "A JD and at least one experience are required.",
    );
  }
  validateExperienceIds(experienceIds);
}

function validateExperienceIds(experienceIds: readonly string[]): void {
  if (experienceIds.length === 0 || experienceIds.some((value) => !value)) {
    throw new ResumeSourceSnapshotError(
      "invalid_snapshot_request",
      "At least one experience is required.",
    );
  }
  if (new Set(experienceIds).size !== experienceIds.length) {
    throw new ResumeSourceSnapshotError(
      "duplicate_experience_id",
      "Experience IDs in a source snapshot must be unique.",
    );
  }
}
