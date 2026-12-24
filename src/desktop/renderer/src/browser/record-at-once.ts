import type { ApplicationCreateInput, DesktopApi } from "../../../shared/types.js";

/**
 * "I have submitted" about a saved job says all a record needs: it is saved without opening the form.
 * Returns nothing when something is missing, the job was recorded before or saving fails; the form
 * then lets the user look first.
 */
export async function recordAtOnce(
  api: Pick<DesktopApi["applications"], "list" | "prepareCreate" | "executeProposal">,
  initial: Partial<ApplicationCreateInput>,
): Promise<{ applicationId: string; name: string } | undefined> {
  const { jdId, companyName, roleName, deliveryMethod } = initial;
  if (!jdId || !companyName?.trim() || !roleName?.trim() || !deliveryMethod) return undefined;
  try {
    if ((await api.list({ limit: 500 })).items.some((item) => item.jdId === jdId)) return undefined;
    const proposal = await api.prepareCreate({ ...initial, companyName, roleName, deliveryMethod });
    if (proposal.duplicate) return undefined;
    const { id } = await api.executeProposal(proposal.id);
    return { applicationId: id, name: `${companyName} · ${roleName}` };
  } catch {
    return undefined;
  }
}
