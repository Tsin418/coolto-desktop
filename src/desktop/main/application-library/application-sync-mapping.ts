import { datedOffer, type ApplicationOffer } from "../../../tracker/offer.js";
import {
  type ApplicationCreateInput,
  type ApplicationDeliveryMethod,
  type ApplicationListOptions,
  type ApplicationRecord,
  type ApplicationStatus,
  type ApplicationTransitionInput,
  type ApplicationUpdateInput,
} from "../../../tracker/types.js";
import {
  compareKeysetDesc,
  encodeKeysetCursor,
  keysetCursorStart,
} from "../sync/keyset-cursor.js";

export interface ApplicationSnapshots {
  resumeFileId?: string | null;
  jdTitle: string | null;
  resumeTitle: string | null;
  resumeContentHash: string | null;
}

export function toApplicationCreatePayload(
  input: ApplicationCreateInput,
  snapshots: ApplicationSnapshots,
): Record<string, unknown> {
  return {
    jdId: input.jdId ?? null,
    resumeId: input.resumeId ?? null,
    ...fileField(snapshots.resumeFileId),
    companyName: input.companyName.trim(),
    roleName: input.roleName.trim(),
    jdTitleSnapshot: snapshots.jdTitle,
    resumeTitleSnapshot: snapshots.resumeTitle,
    resumeContentHashSnapshot: snapshots.resumeContentHash,
    ...storedMethod(input.deliveryMethod),
    targetUrl: input.targetUrl ?? null,
    appliedAt: input.appliedAt ?? null,
    pendingConfirmation: input.pendingConfirmation ?? false,
    source: input.source ?? "manual",
    dedupeKey: input.dedupeKey ?? null,
    companyBusiness: input.companyBusiness ?? null,
    roleSummary: input.roleSummary ?? null,
    companyCulture: input.companyCulture ?? null,
    ...givenFields(input),
  };
}

export function toApplicationUpdatePayload(
  input: ApplicationUpdateInput,
  resumeFileId?: string | null,
): Record<string, unknown> {
  return {
    jdId: input.jdId,
    resumeId: input.resumeId,
    ...fileField(resumeFileId),
    resumeContentHashSnapshot: input.resumeContentHashSnapshot,
    companyName: input.companyName.trim(),
    roleName: input.roleName.trim(),
    ...storedMethod(input.deliveryMethod),
    targetUrl: input.targetUrl,
    appliedAt: input.appliedAt,
    pendingConfirmation: input.pendingConfirmation,
    companyBusiness: input.companyBusiness,
    roleSummary: input.roleSummary,
    companyCulture: input.companyCulture,
    rejectionReason: input.rejectionReason,
    ...givenFields(input),
  };
}

export function toApplicationTransitionPayload(
  input: ApplicationTransitionInput,
): Record<string, unknown> {
  return {
    toStatus: input.toStatus,
    occurredAt: input.occurredAt ?? null,
    reason: input.reason ?? null,
    ...(input.correction ? { correction: true } : {}),
  };
}

export function buildLocalApplication(
  id: string,
  input: ApplicationCreateInput,
  snapshots: ApplicationSnapshots,
  now: string,
): Record<string, unknown> {
  return {
    id,
    ...toApplicationCreatePayload(input, snapshots),
    status: "applied",
    rejectionReason: null,
    entityVersion: 1,
    createdAt: now,
    updatedAt: now,
  };
}

export function buildUpdatedApplication(
  current: ApplicationRecord,
  input: ApplicationUpdateInput,
  snapshots: ApplicationSnapshots,
  now: string,
): Record<string, unknown> {
  return {
    ...toProjectionPayload(current),
    ...toApplicationUpdatePayload(input),
    resumeFileId: snapshots.resumeFileId ?? null,
    jdTitleSnapshot: snapshots.jdTitle,
    resumeTitleSnapshot: snapshots.resumeTitle,
    resumeContentHashSnapshot: snapshots.resumeContentHash,
    ...storedOffer(datedOffer(current, input.offer, now)),
    updatedAt: now,
  };
}

export function buildTransitionedApplication(
  current: ApplicationRecord,
  toStatus: ApplicationStatus,
  now: string,
): Record<string, unknown> {
  return {
    ...toProjectionPayload(current), ...storedMethod(current.deliveryMethod), status: toStatus,
    ...storedOffer(datedOffer(current, undefined, now)), updatedAt: now,
  };
}

export function filterApplications(
  applications: ApplicationRecord[],
  options: ApplicationListOptions,
): { items: ApplicationRecord[]; nextCursor: string | null } {
  const query = options.query?.trim().toLocaleLowerCase();
  const filtered = applications.filter((item) => {
    if (options.status && item.status !== options.status) return false;
    if (options.jdId && item.jdId !== options.jdId) return false;
    if (options.resumeId && item.resumeId !== options.resumeId) return false;
    return !query || [item.companyName, item.roleName].some(
      (value) => value.toLocaleLowerCase().includes(query),
    );
  });
  const sorted = [...filtered].sort(compareKeysetDesc);
  const start = keysetCursorStart(options.cursor, sorted);
  const limit = clampLimit(options.limit);
  const items = sorted.slice(start, start + limit);
  const next = start + limit < sorted.length ? items.at(-1) : undefined;
  return { items, nextCursor: next ? encodeKeysetCursor(next) : null };
}

/** What a writer that does not know about these fields leaves out keeps its stored value. */
function givenFields(
  input: Pick<ApplicationUpdateInput, "contact" | "referralCode" | "offer">,
): Record<string, unknown> {
  return {
    ...(input.contact === undefined ? {} : { contact: input.contact?.trim() || null }),
    ...(input.referralCode === undefined ? {} : { referralCode: input.referralCode?.trim() || null }),
    ...(input.offer === undefined ? {} : { offer: input.offer }),
  };
}

/**
 * Releases up to 0.1.27 know these four ways only, and one record with another kept their whole
 * list from opening. A newer way is stored as 其他方式 with its own name beside it.
 */
const FIRST_METHODS: ReadonlySet<string> = new Set(["form_fill", "email_fill", "manual", "other"]);
function storedMethod(method: ApplicationDeliveryMethod): Record<string, unknown> {
  return FIRST_METHODS.has(method)
    ? { deliveryMethod: method }
    : { deliveryMethod: "other", deliveryChannel: method };
}

/**
 * The time of the answer is kept beside the offer, not in it: earlier builds refuse an offer with a
 * field they do not know, and would no longer show the application after a step back to them.
 */
function storedOffer(offer: ApplicationOffer | null): Record<string, unknown> {
  if (!offer?.decidedAt) return { offer };
  const { decidedAt, ...rest } = offer;
  return { offer: rest, offerDecidedAt: decidedAt };
}

/** Only an application that used an uploaded file names one. */
function fileField(resumeFileId: string | null | undefined): Record<string, unknown> {
  return resumeFileId ? { resumeFileId } : {};
}

function toProjectionPayload(value: ApplicationRecord): Record<string, unknown> {
  const { deletedAt: _deletedAt, syncStatus: _syncStatus, ...payload } = value;
  return payload;
}

function clampLimit(limit: number | undefined): number {
  return limit && Number.isFinite(limit) && limit > 0 ? Math.min(limit, 500) : 100;
}
