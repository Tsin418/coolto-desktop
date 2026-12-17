import { recordLocalDiagnostic } from "../../../diagnostics/local-event-log.js";
import { requireScopedEnvelopeDigest } from "../../../privacy/local-scope.js";
import type {
  LocalResumeDraft,
  ResumeDraftCodec,
} from "../../../resume/draft/types.js";

const SCOPE_MISMATCH = "本地简历草稿来源与当前 API 账号不匹配";

/** The file belongs to another API origin or account: fail closed, never skip it silently. */
export class DraftScopeMismatchError extends Error {}

export interface DraftRecordScope {
  ownerId: string;
  scopeDigest: string | undefined;
}

export function encodeDraftRecord(
  draft: LocalResumeDraft,
  codec: ResumeDraftCodec,
  scope: DraftRecordScope,
): Uint8Array {
  const value = scope.scopeDigest
    ? { scopeDigest: scope.scopeDigest, ownerId: scope.ownerId, value: draft }
    : draft;
  return codec.encode(JSON.stringify(value));
}

/** Returns undefined for an unscoped record of another owner (kept hidden, as before). */
export function decodeDraftRecord(
  bytes: Uint8Array,
  codec: ResumeDraftCodec,
  scope: DraftRecordScope,
): LocalResumeDraft | undefined {
  const parsed = JSON.parse(codec.decode(bytes)) as unknown;
  const value = scope.scopeDigest ? unwrapScoped(parsed, scope) : parsed;
  if (!isLocalResumeDraft(value)) {
    if (scope.scopeDigest) throw new Error(SCOPE_MISMATCH);
    return undefined;
  }
  if (value.ownerId !== scope.ownerId) {
    if (scope.scopeDigest) throw new DraftScopeMismatchError(SCOPE_MISMATCH);
    return undefined;
  }
  return structuredClone(value);
}

function unwrapScoped(parsed: unknown, scope: DraftRecordScope): unknown {
  try {
    return requireScopedEnvelopeDigest(parsed, scope.scopeDigest!, scope.ownerId);
  } catch (error: unknown) {
    // Any object is an envelope (or an unscoped legacy record): only another scope wrote it.
    const isObject = Boolean(parsed) && typeof parsed === "object" && !Array.isArray(parsed);
    if (isObject && error instanceof Error) throw new DraftScopeMismatchError(error.message);
    throw error;
  }
}

/** Damaged files already reported this session, so a library refresh does not repeat them. */
const reportedUnreadableFiles = new Set<string>();

/**
 * Records one skipped draft file as a metadata-only diagnostic (no path, no content), the
 * same way unreadable conversation files are reported. The file itself stays on disk.
 */
export function reportUnreadableDraft(path: string, error: unknown): void {
  if (reportedUnreadableFiles.has(path)) return;
  reportedUnreadableFiles.add(path);
  recordLocalDiagnostic({
    action: "app_start",
    phase: "failure",
    detail: { stage: "resume_draft_unreadable", reason: unreadableReason(error) },
  });
}

/** When the codec cannot even encode, secure storage is down and nothing is readable. */
export function codecAvailable(codec: ResumeDraftCodec): boolean {
  try {
    codec.encode("{}");
    return true;
  } catch {
    return false;
  }
}

function unreadableReason(error: unknown): string {
  if (error instanceof SyntaxError) return "invalid_json";
  const code = error && typeof error === "object" ? Reflect.get(error, "code") : undefined;
  if (typeof code === "string") return code;
  return error instanceof Error && /decrypt/iu.test(error.message) ? "decrypt_failed" : "invalid_record";
}

function isLocalResumeDraft(value: unknown): value is LocalResumeDraft {
  if (!value || typeof value !== "object") return false;
  const draft = value as Partial<LocalResumeDraft>;
  return (
    draft.schemaVersion === "local-resume-draft-v1" &&
    typeof draft.artifactId === "string" &&
    typeof draft.ownerId === "string" &&
    Array.isArray(draft.conversationIds) &&
    typeof draft.title === "string" &&
    typeof draft.createdAt === "string" &&
    typeof draft.updatedAt === "string" &&
    Boolean(draft.workspace) &&
    Array.isArray(draft.checkpoints) &&
    "pendingChange" in draft &&
    "cloudLink" in draft
  );
}
