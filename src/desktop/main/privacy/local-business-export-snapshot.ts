import { createHash, randomUUID } from "node:crypto";

import { BUNDLED_PRIVACY_POLICY } from "../../../privacy/policy.js";
import { canonicalExportJson } from "../../../privacy/export-canonical.js";
import type {
  CloudExportRelationship,
  CloudExportSnapshotEntry,
  CloudExportSnapshotV1,
} from "../../../privacy/types.js";
import type { SyncEntityType } from "../../../sync/types.js";
import type { LocalEntity } from "../sync/local-sync-types.js";

/** Minimal sync surface needed to project UI-visible business assets. */
export interface LocalBusinessExportSource {
  listEntities(entityType: SyncEntityType): LocalEntity[];
  /** Separates records that are damaged; a source without it fails as a whole. */
  listReadableEntities?(entityType: SyncEntityType): { entities: LocalEntity[]; damaged: unknown[] };
}

const BUSINESS_KINDS = [
  { entityType: "experience" as const, kind: "experience", folder: "experiences" },
  { entityType: "job_description" as const, kind: "jd", folder: "jds" },
  { entityType: "resume" as const, kind: "resume", folder: "resumes" },
  { entityType: "application" as const, kind: "application", folder: "applications" },
  {
    entityType: "application_status_event" as const,
    kind: "application_status_event",
    folder: "application-status-events",
  },
  { entityType: "interview_round" as const, kind: "interview_round", folder: "interviews" },
  { entityType: "application_note" as const, kind: "application_note", folder: "notes" },
  { entityType: "reminder" as const, kind: "reminder", folder: "reminders" },
  { entityType: "user_profile" as const, kind: "user_profile", folder: "profile" },
  { entityType: "user_preference" as const, kind: "user_preference", folder: "preferences" },
];

const STRIP_KEYS = new Set([
  "ownerid", "owner_id", "userid", "user_id",
  "accesstoken", "access_token", "password", "api_key", "apikey",
  "passphrase", "absolute_path", "absolutepath", "private_key", "privatekey",
]);

/**
 * Build a CloudExportSnapshotV1-shaped package from the local sync store so OSS
 * 「导出本机数据」includes everything the user entered (experiences, JDs, resumes,
 * applications with their records, profile, preferences) even when includeCloudAssets
 * is false (no Coolto cloud).
 */
export function buildLocalBusinessSnapshot(input: {
  source: LocalBusinessExportSource;
  accountScopeDigest: string;
  policyVersion?: string;
  capturedAt?: string;
  snapshotId?: string;
  /** Told how many records are missing because they cannot be read. */
  onDamaged?: ((count: number) => void) | undefined;
}): CloudExportSnapshotV1 {
  const capturedAt = input.capturedAt ?? new Date().toISOString();
  const entries: CloudExportSnapshotEntry[] = [];
  const counts: Record<string, number> = {};
  const byKind = new Map<string, LocalEntity[]>();
  const damaged: unknown[] = [];

  for (const spec of BUSINESS_KINDS) {
    const stored = input.source.listReadableEntities?.(spec.entityType)
      ?? { entities: input.source.listEntities(spec.entityType), damaged: [] };
    damaged.push(...stored.damaged);
    const live = stored.entities.filter((entity) => entity.operation !== "delete");
    byKind.set(spec.kind, live);
    counts[spec.kind] = live.length;
    for (const entity of live) {
      const value = sanitizeExportValue(entity.payload);
      const body = canonicalExportJson(value);
      entries.push({
        // The profile is stored under the owner id, which an export never names.
        path: `local-business/${spec.folder}/${spec.kind === "user_profile" ? "profile" : entity.entityId}.json`,
        kind: spec.kind,
        bytes: Buffer.byteLength(body, "utf8"),
        sha256: createHash("sha256").update(body, "utf8").digest("hex"),
        protected: true,
        value,
      });
    }
  }

  // A key that fits nothing is not a backup with gaps.
  if (damaged.length > 0 && entries.length === 0) throw damaged[0];
  input.onDamaged?.(damaged.length);

  const relationships = buildRelationships(byKind);
  const relationshipBody = canonicalExportJson(relationships);
  const relationshipSha256 = createHash("sha256")
    .update(relationshipBody, "utf8").digest("hex");
  const rootMaterial = canonicalExportJson({ entries, relationships, counts });
  return {
    schemaVersion: 1,
    snapshotId: input.snapshotId ?? randomUUID(),
    capturedAt,
    policyVersion: input.policyVersion ?? BUNDLED_PRIVACY_POLICY.policyVersion,
    accountScopeDigest: input.accountScopeDigest,
    entries,
    relationships,
    counts,
    relationshipCount: relationships.length,
    relationshipSha256,
    rootSha256: createHash("sha256").update(rootMaterial, "utf8").digest("hex"),
  };
}

function buildRelationships(
  byKind: Map<string, LocalEntity[]>,
): CloudExportRelationship[] {
  const relationships: CloudExportRelationship[] = [];
  for (const entity of byKind.get("application") ?? []) {
    const jdId = stringField(entity.payload, "jdId");
    const resumeId = stringField(entity.payload, "resumeId");
    if (jdId) {
      relationships.push({
        from: `jd:${jdId}`, relation: "applied_with", to: `application:${entity.entityId}`,
      });
    }
    if (resumeId) {
      relationships.push({
        from: `resume:${resumeId}`, relation: "attached_to", to: `application:${entity.entityId}`,
      });
    }
  }
  for (const entity of byKind.get("resume") ?? []) {
    const experienceIds = entity.payload.experienceIds;
    if (!Array.isArray(experienceIds)) continue;
    for (const experienceId of experienceIds) {
      if (typeof experienceId !== "string" || !experienceId.trim()) continue;
      relationships.push({
        from: `experience:${experienceId}`,
        relation: "used_by",
        to: `resume:${entity.entityId}`,
      });
    }
  }
  return relationships;
}

function stringField(payload: Record<string, unknown>, key: string): string | undefined {
  const value = payload[key];
  return typeof value === "string" && value.trim() ? value : undefined;
}

function sanitizeExportValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitizeExportValue);
  if (!value || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (STRIP_KEYS.has(key.toLowerCase())) continue;
    out[key] = sanitizeExportValue(item);
  }
  return out;
}
