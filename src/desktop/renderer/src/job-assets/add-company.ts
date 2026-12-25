/** Writes only the company of a saved job; the user's own words and the press of the button confirm it. */
import type { DesktopApi } from "../../../shared/types.js";
import { jdFormOf, toJdFormInput } from "./jd-form.js";

export async function addCompany(api: DesktopApi["jobAssets"], jdId: string, company: string): Promise<void> {
  const jd = (await api.get()).jds.find((item) => item.id === jdId);
  if (!jd) throw new Error("这个岗位已经不在了");
  const changes = toJdFormInput({ ...jdFormOf(jd), company });
  await api.executeJdProposal((await api.prepareJdUpdate({ jdId, changes })).id);
}
