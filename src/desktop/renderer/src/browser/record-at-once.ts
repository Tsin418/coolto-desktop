import type { ApplicationCreateInput, DesktopApi } from "../../../shared/types.js";

type Recorded = { applicationId: string; name: string } | undefined;
type Api = Pick<DesktopApi["applications"], "list" | "prepareCreate" | "executeProposal">;

/** A double click reaches this window as two requests; both get the one record. */
const DOUBLE_CLICK_MS = 3_000;
const recent = new Map<string, { at: number; done: Promise<Recorded> }>();

export function recordAtOnce(api: Api, initial: Partial<ApplicationCreateInput>): Promise<Recorded> {
  const key = initial.jdId ?? "";
  const last = recent.get(key);
  if (last && Date.now() - last.at < DOUBLE_CLICK_MS) return last.done;
  const done = record(api, initial).then((saved) => {
    // Nothing was saved: the next click starts over.
    if (!saved) recent.delete(key);
    return saved;
  });
  recent.set(key, { at: Date.now(), done });
  return done;
}

/**
 * "I have submitted" about a saved job says all a record needs: it is saved without opening the form.
 * Returns nothing when something is missing, the job was recorded before or saving fails; the form
 * then lets the user look first.
 */
async function record(api: Api, initial: Partial<ApplicationCreateInput>): Promise<Recorded> {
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
