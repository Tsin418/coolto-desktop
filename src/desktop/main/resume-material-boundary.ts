const MATERIAL_BOUNDARY_TOOLS = new Set([
  "create_resume_workspace",
  "apply_resume_content",
  "add_resume_material",
  "pause_resume_for_material",
  "get_resume_workspace",
]);

/** The last resume result put facts the user did not type behind a confirmation card. */
export function awaitingMaterialApproval(
  results: readonly { toolName: string; isError?: boolean; details?: unknown }[],
): boolean {
  const last = results.at(-1);
  if (last?.toolName !== "add_resume_material" || last.isError) return false;
  return typeof (last.details as { approvalRequestId?: unknown } | undefined)
    ?.approvalRequestId === "string";
}

/** A successful workspace result may create one host-owned user boundary. */
export function crossedResumeMaterialBoundary(
  results: readonly { toolName: string; isError?: boolean }[],
): boolean {
  return results.some((result) =>
    !result.isError && MATERIAL_BOUNDARY_TOOLS.has(result.toolName)
  );
}
