import { ref } from "vue";

import type { DesktopApi } from "../../../shared/types.js";

/** The name shown in the sidebar; the profile dialog keeps it current. Empty while unknown. */
export const profileName = ref("");

export async function loadProfileName(api: Pick<DesktopApi, "profile">): Promise<void> {
  try {
    profileName.value = (await api.profile.get()).fullName?.trim() ?? "";
  } catch {
    // Only a label: the dialog itself says what is wrong when it is opened.
  }
}
