import type { AgentTool } from "@earendil-works/pi-agent-core";
import type { TSchema } from "@earendil-works/pi-ai";

import type { ResumeContactField } from "../../resume/contracts/profile-contact.js";
import {
  isMissingPrerequisite,
  missingPrerequisitesText,
} from "../../resume/generation-prerequisites.js";
import type { ResumeSourceSnapshotBuilder } from "../../resume/source-snapshot.js";

export const MISSING_PREREQUISITES = "missing_prerequisites";

const NEXT_STEP =
  "把 tellUser 如实告诉用户，然后停下等待；补齐前不要再次调用 create_resume_workspace。" +
  "用户在对话里给出联系方式时，用一次 prepare_profile_update 请用户确认保存；" +
  "给出经历时先保存到经历库。不得猜测，也不得从经历或其他资料推断。";

/** Names everything the user still has to add at once, instead of failing on the first gap. */
export function explainMissingPrerequisites<Parameters extends TSchema>(
  snapshotBuilder: ResumeSourceSnapshotBuilder,
  tool: AgentTool<Parameters>,
): AgentTool<Parameters> {
  return {
    ...tool,
    execute: async (toolCallId, params, signal, onUpdate) => {
      try {
        return await tool.execute(toolCallId, params, signal, onUpdate);
      } catch (error: unknown) {
        if (!isMissingPrerequisite(error)) throw error;
        const missing = await snapshotBuilder.missingPrerequisites(signal);
        // Nothing is missing: the selection was empty or out of date, not the library.
        if (!missing.contact.length && !missing.education && !missing.experiences) {
          throw new Error("所选经历为空或已不可用，请用 search_experiences 重新读取经历库后再选择");
        }
        const payload = {
          status: MISSING_PREREQUISITES,
          tellUser: missingPrerequisitesText(missing),
          next: NEXT_STEP,
        };
        return {
          content: [{ type: "text" as const, text: JSON.stringify(payload) }],
          details: { ...payload, missingContact: missing.contact },
        };
      }
    },
  };
}

/** The contact fields that ended this run; undefined when it did not end that way. */
export function missingContactOfRun(
  messages: readonly { role: string; toolName?: string; details?: unknown }[],
): ResumeContactField[] | undefined {
  const start = messages.findLastIndex((message) => message.role === "user");
  const last = messages.slice(start + 1).findLast((message) =>
    message.role === "toolResult" && message.toolName === "create_resume_workspace");
  const details = last?.details as { status?: unknown; missingContact?: ResumeContactField[] } | undefined;
  return details?.status === MISSING_PREREQUISITES && details.missingContact?.length
    ? details.missingContact : undefined;
}
