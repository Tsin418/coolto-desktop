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
let continuation: (() => void) | undefined;

/** Opens the settings at one section from anywhere in the window. */
export function openSettings(section: SettingsSection): void {
  continuation = undefined;
  openers.forEach((listener) => listener(section));
}

/** Opens the AI settings to get past something. Once a model is connected they close and `next` runs. */
export function connectModel(next: () => void = () => undefined): void {
  openSettings("ai");
  continuation = next;
}

/** What to go on with now that a model is connected, once. Undefined when the user came on their own. */
export function takeContinuation(): (() => void) | undefined {
  const next = continuation;
  continuation = undefined;
  return next;
}

/** Whether something waits for the model. */
export function hasContinuation(): boolean {
  return continuation !== undefined;
}

/** The app shell shows the dialog; it is the only subscriber. */
export function onOpenSettings(listener: (section: SettingsSection) => void): () => void {
  openers.add(listener);
  return () => { openers.delete(listener); };
}

/** A page that shows what the settings decide reads it again when they close. */
export function settingsClosed(): void {
  continuation = undefined;
  settingsChanged();
}

/** The same for a change that was only finished after they had closed. */
export function settingsChanged(): void {
  closers.forEach((listener) => listener());
}

export function onSettingsClosed(listener: () => void): () => void {
  closers.add(listener);
  return () => { closers.delete(listener); };
}
