import type { UserProfile } from "../../../../api/types.js";
import { normalizeScope, scopeKey } from "../../../../preference/normalizer.js";
import type { PreferenceScopeV1, PreferenceV1 } from "../../../../preference/types.js";
import type { PlainRecord } from "../../../../privacy/restore-data.js";
import type { SyncEntityType } from "../../../../sync/types.js";
import { createUuidV7 } from "../../../../sync/uuid-v7.js";
import type { RestoreKind } from "../../../shared/types/data-restore.js";
import { toPreferenceMutationPayload } from "../../preference/preference-sync-mapping.js";
import { profileRules } from "../../preference/profile-rules.js";
import {
  toProfileLocalPayload, toProfileServerPushPayload, toUserProfile,
} from "../../profile/profile-sync-mapping.js";
import type { EnqueueMutation } from "../../sync/local-sync-types.js";
import { findReadable, liveEntities } from "../../sync/readable-records.js";
import { importedEntity, readBusinessRecord, type BusinessRecord } from "./business-records.js";
import { planExperienceHistory } from "./experience-history-plan.js";
import { RestoreSelection, type RestoreInput, type RestorePart, type RestorePlan } from "./restore-plan.js";

const INDEPENDENT = [
  ["experience", "experience"], ["jd", "jd"], ["resume", "resume"],
] as const satisfies ReadonlyArray<readonly [string, RestoreKind]>;
const CHILDREN = [
  ["interview_round", "interview"], ["application_note", "note"], ["reminder", "reminder"],
] as const satisfies ReadonlyArray<readonly [string, RestoreKind]>;

/**
 * Profile, preferences, experiences, jobs, resumes and applications with their records. All of
 * it is written in one transaction, so a crash leaves either none or all of it.
 */
export const planBusinessRestore: RestorePart = async (input) => {
  const { syncStore, ownerId } = input.targets;
  const mutations: EnqueueMutation[] = [];
  // One that cannot be read counts as missing: the file has it, and nothing is left of it here.
  const live = (type: SyncEntityType, id: string): boolean => {
    const entity = findReadable(syncStore, type, id);
    return entity !== undefined && entity.operation !== "delete";
  };
  const damaged = ({ entityType, id }: BusinessRecord): boolean =>
    syncStore.getEntityOrBlank(entityType, id) !== undefined && !findReadable(syncStore, entityType, id);
  const select = (
    source: string, kind: RestoreKind,
    exists: (record: BusinessRecord) => boolean = (record) => live(record.entityType, record.id),
    prepare: (record: BusinessRecord) => BusinessRecord | undefined = (record) => record,
  ): RestoreSelection<BusinessRecord> => {
    const selection = new RestoreSelection<BusinessRecord>(kind);
    for (const value of input.content.business.get(source) ?? []) {
      selection.add(() => prepare(readBusinessRecord(source, value, ownerId)), exists);
    }
    mutations.push(...selection.added.map(creation));
    return selection;
  };

  const profile = planProfile(input, mutations);
  const preferences = planPreferences(input, live, mutations);
  const independent = INDEPENDENT.map(([source, kind]) => select(source, kind));
  const history = planExperienceHistory(input, independent[0]!.added);
  const applications = select("application", "application", undefined, (record) => withStoredFile(record, input));
  const added = new Set(applications.added.map((record) => record.id));
  const ownerOf = (record: BusinessRecord): string => String(record.payload.applicationId);
  // The status history belongs to the status it led to, so it only comes with its application.
  select("application_status_event", "application", undefined, (record) =>
    added.has(ownerOf(record)) || (damaged(record) && live("application", ownerOf(record))) ? record : undefined);
  const interviews = new Set<string>();
  const children = CHILDREN.map(([source, kind]) => {
    const selection = select(source, kind, undefined, (record) => {
      // Left over from a deleted application: no page showed it on the old computer either.
      if (!added.has(ownerOf(record)) && !live("application", ownerOf(record))) return undefined;
      if (kind === "interview") return record;
      const round = record.payload.interviewRoundId;
      const linked = typeof round === "string" && (interviews.has(round) || live("interview_round", round));
      return linked ? record : { ...record, payload: { ...record.payload, interviewRoundId: null } };
    });
    if (kind === "interview") for (const record of selection.added) interviews.add(record.id);
    return selection.count();
  });
  return {
    counts: [profile, preferences, ...independent.map((selection) => selection.count()), applications.count(), ...children],
    write: async () => {
      if (mutations.length > 0) syncStore.enqueueMany(mutations);
      history.write();
    },
  };
};

function creation(record: BusinessRecord): EnqueueMutation {
  return {
    operationId: createUuidV7(), entityType: record.entityType, entityId: record.id,
    action: "create", expectedVersion: null, payload: record.payload,
  };
}

/** The original resume may have a new id here; its title and content hash are frozen anyway. */
function withStoredFile(record: BusinessRecord, input: RestoreInput): BusinessRecord {
  const stored = input.deliveryFileIds.get(String(record.payload.resumeFileId));
  return stored ? { ...record, payload: { ...record.payload, resumeFileId: stored } } : record;
}

function planPreferences(
  input: RestoreInput,
  live: (type: SyncEntityType, id: string) => boolean,
  mutations: EnqueueMutation[],
): RestorePlan["counts"][number] {
  const { syncStore, ownerId } = input.targets;
  const slot = (value: PlainRecord): string =>
    `${String(value.key)}|${scopeKey(normalizeScope(value.scope) as PreferenceScopeV1)}`;
  const taken = new Set(liveEntities(syncStore, "user_preference")
    .filter((entity) => entity.payload.status === "active")
    .map((entity) => slot(entity.payload)));
  const profile = currentProfile(input);
  const inProfile = new Set<unknown>(profile ? profileRules(profile, ownerId).map(({ key }) => key) : []);
  if (profile?.resumeStyle && profile.resumeStyle !== "standard") inProfile.add("resume.tone");
  const selection = new RestoreSelection<BusinessRecord>("preference");
  for (const value of input.content.business.get("user_preference") ?? []) {
    selection.add(
      () => readBusinessRecord("user_preference", value, ownerId),
      // Two active rules for the same thing would contradict each other; the one here stays.
      (record) => live("user_preference", record.id) ||
        (record.payload.status === "active" &&
          (taken.has(slot(record.payload)) || inProfile.has(record.payload.key))),
    );
  }
  mutations.push(...selection.added.map((record) => ({
    ...creation(record),
    payload: toPreferenceMutationPayload(record.payload as unknown as PreferenceV1, ownerId),
    localPayload: record.payload,
  })));
  return selection.count();
}

/** The profile is one record: it is filled in when it is still empty here, never merged. */
function planProfile(input: RestoreInput, mutations: EnqueueMutation[]): RestorePlan["counts"][number] {
  const { syncStore, ownerId } = input.targets;
  const selection = new RestoreSelection<{ id: string; profile: UserProfile }>("profile");
  const stored = syncStore.getEntityOrBlank("user_profile", ownerId);
  const current = currentProfile(input);
  for (const value of input.content.business.get("user_profile") ?? []) {
    selection.add(
      () => ({ id: ownerId, profile: toUserProfile(importedEntity("user_profile", ownerId, value)) }),
      ({ profile }) => isEmptyProfile(profile) || (current !== undefined && !isEmptyProfile(current)),
    );
  }
  for (const { profile } of selection.added) {
    mutations.push({
      operationId: createUuidV7(), entityType: "user_profile", entityId: ownerId, action: "update",
      expectedVersion: stored?.entityVersion ?? 0,
      payload: toProfileServerPushPayload(profile), localPayload: toProfileLocalPayload(profile),
    });
  }
  return selection.count();
}

/** A damaged one comes without content, and counts as not filled in. */
function currentProfile({ targets: { syncStore, ownerId } }: RestoreInput): UserProfile | undefined {
  const stored = syncStore.getEntityOrBlank("user_profile", ownerId);
  return stored && stored.operation !== "delete" && Object.keys(stored.payload).length > 0
    ? toUserProfile(stored) : undefined;
}

/** Language and style are preset, so they do not make a profile somebody filled in. */
function isEmptyProfile(profile: UserProfile): boolean {
  const { preferredLanguage: _language, resumeStyle: _style, entityVersion: _version, updatedAt: _at, ...facts } = profile;
  return Object.values(facts).every((value) => value == null || value === "" ||
    (Array.isArray(value) && value.length === 0));
}
