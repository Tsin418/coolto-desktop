import { TOOL_GROUPS, type ToolGroup } from "../../tools/tool-groups.js";
import { BASE_RULES, TOOL_GROUP_RULES } from "./base-rules.js";
import { ANSWER_RULES, BROWSER_RULES } from "./browser-rules.js";
import { CONTACT_RULES } from "./contact-rules.js";
import { ATTACH_FILE_RULES, DELIVERY_FILE_RULES, KEEP_FILE_RULES } from "./delivery-file-rules.js";
import { JOB_RULES } from "./job-rules.js";
import { MATERIAL_RULES } from "./material-rules.js";
import { PROFILE_RULES } from "./profile-rules.js";
import { RESUME_RULES } from "./resume-rules.js";
import { TARGET_JOB_RULES } from "./target-job-rules.js";
import { TASK_RULES } from "./task-rules.js";
import { TASK_RUN_RULES } from "./task-run-rules.js";
import { TRACKER_RULES } from "./tracker-rules.js";

/** Rules in the order they are sent, each with the groups that need them. */
const SECTIONS: ReadonlyArray<{ text: string; groups: readonly ToolGroup[] }> = [
  { text: PROFILE_RULES, groups: ["resume", "materials"] },
  { text: DELIVERY_FILE_RULES, groups: ["materials", "browser"] },
  { text: KEEP_FILE_RULES, groups: ["materials"] },
  { text: ATTACH_FILE_RULES, groups: ["browser"] },
  { text: TARGET_JOB_RULES, groups: ["jobs", "resume"] },
  { text: RESUME_RULES, groups: ["resume"] },
  { text: CONTACT_RULES, groups: ["resume", "materials"] },
  { text: MATERIAL_RULES, groups: ["materials"] },
  { text: JOB_RULES, groups: ["jobs"] },
  { text: BROWSER_RULES, groups: ["browser"] },
  { text: ANSWER_RULES, groups: ["browser", "materials"] },
  { text: TRACKER_RULES, groups: ["tracker"] },
  { text: TASK_RULES, groups: ["tasks"] },
];

export interface PromptParts {
  groups: Iterable<ToolGroup>;
  /** `load_tools` is among the tools, so the prompt says what it opens. */
  canLoad?: boolean;
  /** The chat works on a background task the user has confirmed. */
  runningTask?: boolean;
}

export function composeSystemPrompt({ groups, canLoad = false, runningTask = false }: PromptParts): string {
  const wanted = new Set(groups);
  return [
    BASE_RULES,
    ...(canLoad ? [TOOL_GROUP_RULES] : []),
    ...SECTIONS.filter((section) => section.groups.some((group) => wanted.has(group))).map(({ text }) => text),
    ...(runningTask ? [TASK_RUN_RULES] : []),
  ].join("\n\n");
}

/** Every rule at once, for a run without a host that chooses. */
export const FULL_SYSTEM_PROMPT = composeSystemPrompt({ groups: TOOL_GROUPS, runningTask: true });
