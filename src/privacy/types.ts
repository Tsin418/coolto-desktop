export const PRIVACY_POLICY_VERSION = "privacy-2026-12-24-v1" as const;

export type ExportSnapshotMode =
  | "synchronized"
  | "local_pending"
  | "offline_stale";

/**
 * The export file keeps the names it had when the records came from a server, so that files of
 * every version can be restored and decrypted by the same code.
 */
export interface CloudExportSnapshotEntry {
  path: string;
  kind: string;
  bytes: number;
  sha256: string;
  protected: boolean;
  value: unknown;
}

export interface CloudExportRelationship {
  from: string;
  relation: string;
  to: string;
}

export interface CloudExportSnapshotV1 {
  schemaVersion: 1;
  snapshotId: string;
  capturedAt: string;
  policyVersion: string;
  accountScopeDigest: string;
  entries: CloudExportSnapshotEntry[];
  relationships: CloudExportRelationship[];
  counts: Record<string, number>;
  relationshipCount: number;
  relationshipSha256: string;
  rootSha256: string;
}
