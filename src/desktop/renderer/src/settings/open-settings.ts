export type SettingsSection =
  | "profile"
  | "ai"
  | "connections"
  | "automation"
  | "privacy"
  | "preferences"
  | "help";

const openers = new Set<(section: SettingsSection) => void>();
const closers = new Set<() => void>();

/** Opens the settings at one section from anywhere in the window. */
export function openSettings(section: SettingsSection): void {
  openers.forEach((listener) => listener(section));
}

/** The app shell shows the dialog; it is the only subscriber. */
export function onOpenSettings(listener: (section: SettingsSection) => void): () => void {
  openers.add(listener);
  return () => { openers.delete(listener); };
}

/** A page that shows what the settings decide reads it again when they close. */
export function settingsClosed(): void {
  closers.forEach((listener) => listener());
}

export function onSettingsClosed(listener: () => void): () => void {
  closers.add(listener);
  return () => { closers.delete(listener); };
}
