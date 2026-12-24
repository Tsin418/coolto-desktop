import { computed, onScopeDispose, ref } from "vue";

import type { DesktopApi, ProfileContactView, ProfileWriteProposal } from "../../../shared/types.js";
import { desktopErrorMessage } from "../chat/desktop-error-message.js";
import { askAboutKeptText } from "../app/open-forms.js";
import { translate } from "../i18n/locale.js";
import { announceSaved } from "../lib/announce-saved.js";
import {
  cloneProfileDraft, profileChanges, profileDraft, profileDraftEqual, profileFormErrors,
  type ProfileFormDraft, type ProfileFormErrors, type ProfileTargetDraft,
} from "./profile-form.js";
import { profileName } from "./profile-name.js";

/** The page never starts with an empty list and a button; the first direction is the main one. */
const blankTarget = (isPrimary: boolean): ProfileTargetDraft =>
  ({ id: crypto.randomUUID(), idKind: "opaque", role: "", industries: "", locations: "", isPrimary });

interface Edit { draft: ProfileFormDraft; baseline: ProfileFormDraft }
/** What was typed on the page and not saved yet; still there after a look at another page. */
let unsaved: Edit | undefined;
/** Whether the page on screen has something to save. */
let pageDirty: (() => boolean) | undefined;
askAboutKeptText(() => unsaved || pageDirty?.() ? translate("个人信息") : undefined);

/** One form for everything the user says about themselves: edited in place, saved at once. */
export function useProfileForm(api: DesktopApi, options: { keepUnsaved?: boolean } = {}) {
  const profile = ref<ProfileContactView>();
  const draft = ref<ProfileFormDraft>();
  const baseline = ref<ProfileFormDraft>();
  const errors = ref<ProfileFormErrors>({});
  const busy = ref(false);
  const error = ref<string>();
  /** What the last save replaced; taking it back is a save of its own. */
  const replaced = ref<ProfileFormDraft>();
  /** The other version of a profile with two, shown before it takes the place of this one. */
  const otherVersion = ref<ProfileWriteProposal>();
  const dirty = computed(() => Boolean(draft.value && baseline.value) && !profileDraftEqual(draft.value!, baseline.value!));
  const blocked = computed(() => profile.value?.syncStatus === "conflict" || profile.value?.syncStatus === "failed");

  let left = false;
  if (options.keepUnsaved) {
    const isDirty = (): boolean => dirty.value;
    pageDirty = isDirty;
    onScopeDispose(() => {
      left = true;
      if (pageDirty === isDirty) pageDirty = undefined;
      // Left before it was read: what an earlier visit kept is still the text to keep.
      if (draft.value) unsaved = dirty.value ? { draft: draft.value, baseline: baseline.value! } : undefined;
    });
  }

  const load = (): Promise<boolean> => run(async () => take(await api.profile.get()));

  /** Something else was saved. The fields stay usable meanwhile: a disabled one loses the cursor. */
  async function refresh(): Promise<void> {
    const current = await api.profile.get().catch(() => undefined);
    if (current && !busy.value) take(current);
  }

  function take(current: ProfileContactView): void {
    if (left) return;
    const edit = draft.value && baseline.value ? { draft: draft.value, baseline: baseline.value }
      : options.keepUnsaved ? unsaved : undefined;
    if (current.updatedAt !== profile.value?.updatedAt) replaced.value = undefined;
    show(current, edit);
    if (options.keepUnsaved) unsaved = undefined;
  }

  /** Something else may have saved the profile meanwhile: only what was typed here stays on top. */
  function show(current: ProfileContactView, edit?: Edit): void {
    profile.value = current;
    profileName.value = current.fullName?.trim() ?? "";
    baseline.value = profileDraft(current);
    if (!baseline.value.careerTargets.length) baseline.value.careerTargets = [blankTarget(true)];
    draft.value = { ...cloneProfileDraft(baseline.value), ...Object.fromEntries(Object.entries(edit?.draft ?? {})
      .filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(edit!.baseline[key as keyof ProfileFormDraft]))) };
  }

  function set<Key extends keyof ProfileFormDraft>(key: Key, value: ProfileFormDraft[Key]): void {
    if (!draft.value) return;
    draft.value = { ...draft.value, [key]: value };
    delete errors.value[key];
    replaced.value = undefined;
  }

  function discard(): void {
    if (profile.value) show(profile.value);
    errors.value = {}; error.value = undefined;
  }

  function setTargets(change: (targets: ProfileTargetDraft[]) => ProfileTargetDraft[]): void {
    if (draft.value) set("careerTargets", change(draft.value.careerTargets));
  }
  const addTarget = (): void => setTargets((targets) => targets.length >= 20 ? targets
    : [...targets, blankTarget(!targets.some(({ isPrimary }) => isPrimary))]);
  const updateTarget = (id: string, field: "role" | "industries" | "locations", value: string): void =>
    setTargets((targets) => targets.map((target) => target.id === id ? { ...target, [field]: value } : target));
  const removeTarget = (id: string): void => setTargets((targets) => {
    const left = targets.filter((target) => target.id !== id);
    return left.some(({ isPrimary }) => isPrimary) ? left
      : left.map((target, index) => ({ ...target, isPrimary: index === 0 }));
  });
  const setPrimary = (id: string): void =>
    setTargets((targets) => targets.map((target) => ({ ...target, isPrimary: target.id === id })));

  /** The user pressed save on a form that shows every value: that is the confirmation. */
  async function save(contactRequired: boolean): Promise<boolean> {
    if (!draft.value || !baseline.value) return false;
    errors.value = profileFormErrors(draft.value, contactRequired);
    if (Object.keys(errors.value).length) return false;
    // With two versions the whole form goes on top of the other one, not only the last edits.
    const other = blocked.value ? profile.value?.syncIssue?.serverProfile : undefined;
    return write(other ? profileDraft(other) : baseline.value, draft.value, !other);
  }

  async function undo(): Promise<boolean> {
    return replaced.value && baseline.value ? write(baseline.value, replaced.value, false) : false;
  }

  async function write(before: ProfileFormDraft, after: ProfileFormDraft, canUndo: boolean): Promise<boolean> {
    const changes = profileChanges(before, after);
    if (!Object.keys(changes).length) { discard(); return true; }
    return run(async () => {
      const proposal = blocked.value ? await api.profile.prepareReapply(changes) : await api.profile.prepareUpdate(changes);
      await finish(proposal);
      replaced.value = canUndo ? cloneProfileDraft(before) : undefined;
    });
  }

  async function showOtherVersion(): Promise<void> {
    await run(async () => { otherVersion.value = await api.profile.prepareAcceptServer(); });
  }
  async function takeOtherVersion(): Promise<void> {
    await run(async () => { await finish(otherVersion.value!); });
  }

  async function finish(proposal: ProfileWriteProposal): Promise<void> {
    const saved = await api.profile.executeProposal(proposal.id);
    otherVersion.value = undefined;
    show({ ...saved, syncStatus: proposal.kind === "accept_server" ? "clean" : "pending" });
    announceSaved();
  }

  async function run(action: () => Promise<void>): Promise<boolean> {
    busy.value = true; error.value = undefined;
    try { await action(); return true; } catch (reason) {
      error.value = reason instanceof Error ? desktopErrorMessage(reason) : "个人信息操作失败";
      return false;
    } finally { busy.value = false; }
  }

  return {
    profile, draft, errors, busy, error, dirty, blocked, replaced, otherVersion,
    load, refresh, set, discard, addTarget, updateTarget, removeTarget, setPrimary,
    save, undo, showOtherVersion, takeOtherVersion,
  };
}
