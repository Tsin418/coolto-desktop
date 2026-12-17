import type {
  AiNativeArtifactDraft, AiNativeArtifactV1, FollowUpDraftArtifactV1,
} from "../../../agent-task/ai-native-artifact-types.js";
import { isIanaTimeZone, resolveInstant } from "../tracker/zoned-instant.js";

type FollowUpDraft = Extract<AiNativeArtifactDraft, { kind: "follow_up_draft" }>;

/** A date-only or offset-less `scheduledFor` is a wall time in the follow-up's own zone. */
export function normalizeFollowUpSchedule(
  scheduledFor: string,
  timezone: string,
  now = Date.now(),
): { scheduledFor: string; timezone: string } {
  const normalizedTimezone = timezone.trim();
  if (!isIanaTimeZone(normalizedTimezone)) {
    throw new Error("跟进时区必须是有效 IANA timezone");
  }
  const timestamp = resolveInstant(scheduledFor, normalizedTimezone, { allowDateOnly: true });
  if (!Number.isFinite(timestamp) || timestamp < now - 5 * 60_000) {
    throw new Error(
      "跟进计划时间无效或已经过期：需 ISO-8601 日期或时间，无时区偏移时按跟进时区解释",
    );
  }
  return {
    scheduledFor: new Date(timestamp).toISOString(),
    timezone: normalizedTimezone,
  };
}

export function followUpDraft(taskId: string, input: {
  applicationId: string; subject: string; body: string;
  scheduledFor: string; timezone: string;
}): FollowUpDraft {
  const schedule = normalizeFollowUpSchedule(input.scheduledFor, input.timezone);
  return {
    kind: "follow_up_draft", taskId,
    dedupeKey: `follow-up:${input.applicationId}:${schedule.scheduledFor}`,
    applicationId: input.applicationId, subject: input.subject.trim(),
    body: input.body.trim(), ...schedule,
  };
}

/**
 * Refuses a second follow-up inside the check interval. A draft already stored for
 * the same time is the artifact store's dedupe slot: an identical retry passes
 * here so the store can return it. When `contentHash` is given, a changed draft
 * for that slot still counts as too close.
 */
export function assertFollowUpSpacing(
  artifacts: AiNativeArtifactV1[],
  applicationId: string,
  scheduledFor: string,
  checkIntervalHours: number,
  contentHash?: string,
): void {
  const timestamp = Date.parse(scheduledFor);
  const minimumGap = checkIntervalHours * 3_600_000;
  const tooClose = artifacts.some((artifact) => artifact.kind === "follow_up_draft" &&
    artifact.applicationId === applicationId &&
    !isRetryOf(artifact, timestamp, contentHash) &&
    Math.abs(Date.parse(artifact.scheduledFor) - timestamp) < minimumGap);
  if (tooClose) throw new Error("同一投递的跟进计划尚未达到授权检查间隔");
}

function isRetryOf(
  artifact: FollowUpDraftArtifactV1,
  timestamp: number,
  contentHash: string | undefined,
): boolean {
  return Date.parse(artifact.scheduledFor) === timestamp &&
    (contentHash === undefined || artifact.contentHash === contentHash);
}
