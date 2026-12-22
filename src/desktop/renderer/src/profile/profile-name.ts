import { ref } from "vue";

import type { DesktopApi } from "../../../shared/types.js";

/** The name shown in the sidebar; the profile dialog keeps it current. Empty while unknown. */
export const profileName = ref("");

let request = 0;

/** The tour has a sample person: a slow answer about one does not replace the other. */
export async function loadProfileName(api: Pick<DesktopApi, "profile">): Promise<void> {
  const own = ++request;
  try {
    const name = (await api.profile.get()).fullName?.trim() ?? "";
    if (own === request) profileName.value = name;
  } catch {
    // Only a label: the dialog itself says what is wrong when it is opened.
  }
}
