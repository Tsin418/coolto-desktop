import type { ResumeContactField } from "../../../../resume/contracts/profile-contact.js";

/** `field` opens the dialog with the cursor in that field, `section` at that part of the form. */
export interface ProfileDialogRequest {
  section?: ProfileFormSection | undefined;
  field?: ResumeContactField | undefined;
}

export type ProfileFormSection = "contact" | "job" | "application" | "writing";

type ProfileDialogListener = (request: ProfileDialogRequest) => void;

const listeners = new Set<ProfileDialogListener>();

/** Opens "个人信息" from anywhere in the window, for example from a message about missing contact data. */
export function openProfileDialog(request: ProfileDialogRequest = {}): void {
  listeners.forEach((listener) => listener({ ...request }));
}

/** The app shell shows the dialog; it is the only subscriber. */
export function onOpenProfileDialog(listener: ProfileDialogListener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
