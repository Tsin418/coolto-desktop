/** Accept payload of an approval card; matches `DesktopApprovalDecision` accept selection. */
export interface ApprovalAcceptSelection {
  profileFields: Array<{ field: string; value: string }>;
  candidateIds: string[];
}

/**
 * Builds the accept payload of an approval card. Both lists are always sent,
 * even when empty: an empty list means the user unticked every item of that
 * kind, and the host must write none of them instead of falling back to defaults.
 */
export function approvalAcceptSelection(
  selectedProfileFields: readonly string[],
  profileValues: Readonly<Record<string, string>>,
  selectedCandidates: readonly string[],
): ApprovalAcceptSelection {
  return {
    profileFields: selectedProfileFields.map((field) => ({
      field, value: profileValues[field] ?? "",
    })),
    candidateIds: [...selectedCandidates],
  };
}
