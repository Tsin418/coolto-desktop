/**
 * What a request to the model carries besides the everyday tools. The user pays for every
 * definition with every message, so a group comes only with the work that needs it.
 */
export const TOOL_GROUPS = ["jobs", "resume", "materials", "browser", "tracker", "tasks"] as const;

export type ToolGroup = typeof TOOL_GROUPS[number];

/** The groups of a tool. A tool that is not named here comes with every request. */
const GROUPS_OF_TOOL: Record<string, readonly ToolGroup[]> = {
  prepare_jd_import: ["jobs"],
  fetch_public_https_text: ["jobs"],
  prepare_match_analysis: ["jobs"],
  extract_page: ["jobs", "materials", "browser"],

  find_resume_reuse_candidates: ["resume"],
  create_resume_workspace: ["resume"],
  get_resume_workspace: ["resume"],
  apply_resume_content: ["resume"],
  assess_resume_evidence: ["resume"],
  add_resume_material: ["resume"],
  confirm_no_resume_material: ["resume"],
  decline_resume_material: ["resume"],
  pause_resume_for_material: ["resume"],
  prepare_experience_sync: ["resume"],
  // A resume stops when a name or a phone number is missing, and is where habits are named.
  prepare_profile_update: ["materials", "resume"],
  prepare_preference_change: ["materials", "resume"],

  begin_experience_material_ingestion: ["materials"],
  record_experience_material_chunk: ["materials"],
  prepare_experience_import: ["materials"],
  prepare_experience_maintenance: ["materials"],
  list_selected_files: ["materials"],
  parse_selected_file: ["materials"],
  save_selected_file_as_delivery_resume: ["materials"],
  list_delivery_resume_files: ["materials", "browser", "tracker"],
  select_delivery_resume_file: ["materials", "browser"],

  request_write_access: ["browser"],
  get_answer_vault: ["browser", "materials"],
  prepare_answer_vault_entry: ["browser", "materials"],
  prepare_answer_vault_removal: ["browser", "materials"],

  prepare_application_record: ["tracker"],
  prepare_mail_tracker_update: ["tracker"],
  prepare_application_reminder: ["tracker"],
  prepare_application_note: ["tracker"],

  prepare_agent_task: ["tasks"],
  prepare_resume_job_loop: ["tasks"],
  prepare_mail_schedule_loop: ["tasks"],
  list_mail_connections: ["tasks"],
};

export function groupsOfTool(name: string): readonly ToolGroup[] {
  return GROUPS_OF_TOOL[name] ?? (name.startsWith("browser_") ? ["browser"] : []);
}

/** The group a call proves to be in use; none for a tool that several groups share. */
export function groupProvenBy(name: string): ToolGroup | undefined {
  const groups = groupsOfTool(name);
  return groups.length === 1 ? groups[0] : undefined;
}

/** The groups that can do something with these tools; a shared tool alone opens none. */
export function groupsAmong(names: Iterable<string>): ToolGroup[] {
  const found = new Set([...names].map(groupProvenBy));
  return TOOL_GROUPS.filter((group) => found.has(group));
}

export function isToolGroup(value: unknown): value is ToolGroup {
  return TOOL_GROUPS.includes(value as ToolGroup);
}
