import type { AgentPromptInput } from "../shared/types.js";

export function promptWithResumeReference(
  text: string,
  reference: NonNullable<AgentPromptInput["resumeReference"]>,
): string {
  if (reference.source === "cloud") {
    return cloudResumePrompt(text, reference);
  }
  return [
    text.trim(),
    "",
    "<resume_reference>",
    `artifact_id: ${reference.artifactId}`,
    `target_type: ${reference.targetType}`,
    `target_id: ${reference.targetId}`,
    `label: ${oneLine(reference.label)}`,
    reference.request === "polish_layout"
      ? "The user clicked 继续排版. Call get_resume_workspace, then follow its nextAction with apply_resume_content until it is stop. Do not ask for material."
      : "Use the restored ResumeWorkspace and stable target ID. Keep all unrelated content unchanged.",
    "</resume_reference>",
  ].join("\n");
}

export function promptWithJdReference(
  text: string,
  reference: NonNullable<AgentPromptInput["jdReference"]>,
): string {
  return [
    text.trim(),
    "",
    "<jd_reference>",
    `jd_id: ${reference.jdId}`,
    `title: ${oneLine(reference.title)}`,
    `requested_action: ${reference.action}`,
    reference.action === "discuss"
      ? "The message is about this saved JD. Read it with get_jd before saying anything about its content. Never expose jd_id in user-facing text."
      : "Use this exact JD for the requested action. Never expose jd_id in user-facing text.",
    "</jd_reference>",
  ].join("\n");
}

/** A name from a posting must not end the block it stands in. */
function oneLine(name: string): string {
  return name.replace(/[<>\s]+/gu, " ").trim();
}

function cloudResumePrompt(
  text: string,
  reference: NonNullable<AgentPromptInput["resumeReference"]>,
): string {
  const createCopy = reference.operationMode === "create_local_copy";
  return [
    text.trim(),
    "",
    "<resume_reference>",
    "source: cloud",
    `resume_id: ${reference.resumeId ?? reference.targetId}`,
    `content_hash: ${reference.contentHash ?? "unknown"}`,
    `label: ${oneLine(reference.label)}`,
    `operation_mode: ${createCopy ? "create_local_copy" : "read_only"}`,
    "Call get_resume with the exact resume_id before answering about its content.",
    createCopy
      ? "The user explicitly confirmed creating a local working copy. Never overwrite the cloud Resume. Rebuild a grounded local candidate from its exact JD and source experience IDs; if either is unavailable, ask only for the missing choice."
      : "This cloud Resume is read-only. Analyze or explain it, but do not create a candidate, prepare a save, or modify any asset. Tell the user to choose 创建可以修改的草稿 before editing.",
    "</resume_reference>",
  ].join("\n");
}
