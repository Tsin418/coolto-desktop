import type { AgentTool } from "@earendil-works/pi-agent-core";
import type { AgentTaskV1 } from "../../../agent-task/task-types.js";
import { carriesMail } from "../../../inbox-signals/mail-in-message.js";
import type { CapabilityAgentTool } from "../../../tools/tool-capabilities.js";

const AGENT_TASK_LIFECYCLE_TOOLS = new Set([
  "task_checkpoint", "task_wait", "task_need_user", "task_complete",
]);
const AGENT_TASK_BOOTSTRAP_TOOLS = new Set([
  "prepare_agent_task", "prepare_resume_job_loop", "prepare_mail_schedule_loop",
  "prepare_follow_up_loop", "prepare_interview_briefing_loop", "prepare_strategy_loop",
  "prepare_risk_deadline_loop", "request_write_access",
]);
/** The review ends in the chat that waits for it; a task shows the values on its last confirmation. */
const CHAT_ONLY_TOOLS = new Set(["browser_start_review"]);
const PROFILE_TOOLS = new Set([
  "get_current_user", "get_user_profile", "prepare_profile_update",
  "get_preferences", "resolve_preferences",
]);
const PREFERENCE_TOOLS = new Set([
  "get_user_profile", "get_preferences", "resolve_preferences",
  "prepare_preference_change",
]);
const DISCOVERY_BLOCKED_PREFIXES = ["browser_", "fetch_inbox", "read_inbox", "list_inbox", "capture_browser_mail"];
/** Also blocked: the follow-up and briefing loops need IDs only the tracker page has. */
const DISCOVERY_BLOCKED = new Set([
  "request_write_access", "browser_submit", "prepare_application_submission",
  "sync_submission_receipt", "confirm_submission_receipt", "record_inbox_signal",
  "prepare_inbox_application_update", "prepare_inbox_interview_update",
  "search_application_candidates", "fetch_job_source", "list_job_leads", "record_job_lead_evaluation",
  "recognize_recruiting_page", "get_application_loop_context", "get_application_strategy_metrics",
  "record_follow_up_draft", "record_interview_brief", "record_strategy_proposal",
  "record_risk_notice", "prepare_loop_reminder",
  "prepare_follow_up_loop", "prepare_interview_briefing_loop",
  "task_checkpoint", "task_wait", "task_need_user", "task_complete",
]);
/** Not after a mail: its text could choose the address to load, or the site a new task may visit. */
const CLOSED_AFTER_MAIL = new Set([
  "fetch_public_https_text", "extract_page", "list_mail_connections", ...AGENT_TASK_BOOTSTRAP_TOOLS,
]);
/** Both need a grant that names the resume. */
const TASK_ONLY_BROWSER_TOOLS = new Set(["browser_submit", "browser_upload_frozen_resume"]);

/**
 * For a message that carries a mail. Its text is somebody else's, so nothing here reaches the
 * network, the browser or a mailbox, and what writes waits for the user's approval.
 */
const MAIL_TOOLS = new Set([
  "search_tracked_applications", "prepare_mail_tracker_update", "prepare_jd_import",
  "search_jds", "get_jd", "search_experiences", "get_experience",
]);

export type ConversationToolContext =
  "discovery" | "profile" | "preference" | "resume" | "browser" | "mail" | "after_mail" | "browser_page";

/** A mail stays in the chat the Agent reads: `after_mail` keeps the web closed to it from then on. */
export function contextForMessage(
  text: string | undefined, earlier: readonly string[] = [],
): ConversationToolContext {
  if (text && carriesMail(text)) return "mail";
  return earlier.some(carriesMail) ? "after_mail" : "discovery";
}

/**
 * What the host sees decides; neither the renderer nor the model can ask for more.
 * `browser_page`: a web page is open in the built-in browser.
 */
export function contextForChat(
  text: string | undefined, activeUrl: string | null | undefined, earlier: readonly string[] = [],
): ConversationToolContext {
  const context = contextForMessage(text, earlier);
  return context === "discovery" && /^https?:/iu.test(activeUrl ?? "") ? "browser_page" : context;
}

export interface ManagedConversationToolScope {
  capabilityProfile: AgentTaskV1["capabilityProfile"];
  allowedActions: readonly string[];
}

export function contextForManagedTask(
  capabilityProfile: ManagedConversationToolScope["capabilityProfile"],
): ConversationToolContext {
  return capabilityProfile === "browser_enhance" ? "browser" : "discovery";
}

export function toolsForConversationRun<T extends AgentTool>(
  tools: T[],
  managedTask: boolean | ManagedConversationToolScope,
  context: ConversationToolContext = "discovery",
): T[] {
  const isManaged = typeof managedTask === "boolean" ? managedTask : true;
  const allowedActions = typeof managedTask === "object"
    ? new Set(managedTask.allowedActions)
    : isManaged ? new Set<string>() : undefined;
  const lifecycleFiltered = isManaged
    ? tools.filter((tool) => tool.name === "request_write_access" ||
      !AGENT_TASK_BOOTSTRAP_TOOLS.has(tool.name) && !CHAT_ONLY_TOOLS.has(tool.name))
    : tools.filter((tool) => !AGENT_TASK_LIFECYCLE_TOOLS.has(tool.name));
  if (context === "profile") {
    return lifecycleFiltered.filter((tool) => (PROFILE_TOOLS.has(tool.name) ||
      (isManaged && AGENT_TASK_LIFECYCLE_TOOLS.has(tool.name))) &&
      (!isManaged || isManagedToolAllowed(tool, allowedActions!)));
  }
  if (context === "preference") {
    return lifecycleFiltered.filter((tool) => (PREFERENCE_TOOLS.has(tool.name) ||
      (isManaged && AGENT_TASK_LIFECYCLE_TOOLS.has(tool.name))) &&
      (!isManaged || isManagedToolAllowed(tool, allowedActions!)));
  }
  if (isManaged) return lifecycleFiltered.filter((tool) => isManagedToolAllowed(tool, allowedActions!));
  if (context === "mail") return lifecycleFiltered.filter((tool) => MAIL_TOOLS.has(tool.name));
  if (context === "after_mail") return lifecycleFiltered.filter((tool) =>
    !isDiscoveryBlocked(tool.name) && !CLOSED_AFTER_MAIL.has(tool.name));
  if (context === "browser") return lifecycleFiltered.filter((tool) =>
    tool.name === "extract_page" || tool.name.startsWith("browser_") ||
    tool.name === "recognize_recruiting_page");
  if (context === "browser_page") return lifecycleFiltered.filter((tool) =>
    !isDiscoveryBlocked(tool.name) || isPageTool(tool.name));
  if (context === "resume") return lifecycleFiltered.filter((tool) => !isDiscoveryBlocked(tool.name));
  return lifecycleFiltered.filter((tool) => !isDiscoveryBlocked(tool.name));
}

/** Reading a page, and filling it behind the write-access card and the review of every value. */
function isPageTool(name: string): boolean {
  return name === "request_write_access" || name.startsWith("browser_") &&
    !name.startsWith("browser_recruiting_form_") && !TASK_ONLY_BROWSER_TOOLS.has(name);
}

function isManagedToolAllowed(tool: AgentTool, allowedActions: ReadonlySet<string>): boolean {
  const capability = (tool as Partial<CapabilityAgentTool>).capability;
  if (AGENT_TASK_LIFECYCLE_TOOLS.has(tool.name)) return allowedActions.has("task.lifecycle");
  if (tool.name === "request_write_access" && !allowedActions.has("browser.write")) return false;
  return Boolean(capability?.requiredScopes.length &&
    capability.requiredScopes.every((scope) => allowedActions.has(scope)));
}

function isDiscoveryBlocked(name: string): boolean {
  return DISCOVERY_BLOCKED.has(name) || DISCOVERY_BLOCKED_PREFIXES.some((prefix) => name.startsWith(prefix));
}
