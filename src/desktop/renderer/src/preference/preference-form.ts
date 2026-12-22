import {
  PREFERENCE_KEYS,
  type PreferenceKeyV1,
  type PreferenceMutationInputV1,
  type PreferenceScopeKind,
  type PreferenceValueV1,
} from "../../../../preference/types.js";
import { isListKey, preferenceAllowsScope, preferenceChoices } from "../../../../preference/key-registry.js";
import { PREFERENCE_KEY_LABELS, PREFERENCE_VALUE_LABELS } from "../../../../preference/preference-labels.js";
import type { PreferenceDesktopView } from "../../../shared/types/preferences.js";
import { joinWords, translate } from "../i18n/locale.js";

export interface PreferenceFormDraft {
  key: PreferenceKeyV1;
  value: string;
  scopeKind: PreferenceScopeKind;
  targetFingerprint: string;
  domain: string;
  priority: string;
}
export type PreferenceFormErrors = Partial<Record<keyof PreferenceFormDraft, string>>;

export const PREFERENCE_FORM_KEYS: readonly PreferenceKeyV1[] = PREFERENCE_KEYS;
export const PREFERENCE_FORM_SCOPES: readonly PreferenceScopeKind[] = [
  "global", "resume", "job_search", "browser_fill", "interview",
];
export function preferenceScopesForKey(key: PreferenceKeyV1): readonly PreferenceScopeKind[] {
  return PREFERENCE_FORM_SCOPES.filter((scope) => preferenceAllowsScope(key, scope));
}

export function preferenceDraft(item?: PreferenceDesktopView): PreferenceFormDraft {
  return {
    key: item?.key ?? "resume.tone",
    value: item ? joinWords([item.value].flat()) : "restrained",
    scopeKind: item?.scope.kind ?? "global",
    targetFingerprint: item?.scope.targetFingerprint ?? "",
    domain: item?.scope.domain ?? "",
    priority: item ? String(item.priority) : "50",
  };
}

/** Another rule starts with its own first value: a tone is no place to work. */
export function preferenceDraftForKey(draft: PreferenceFormDraft, key: PreferenceKeyV1): PreferenceFormDraft {
  return { ...draft, key, value: preferenceChoices(key)?.[0] ?? "" };
}

export function preferenceFormErrors(draft: PreferenceFormDraft): PreferenceFormErrors {
  const errors: Partial<Record<keyof PreferenceFormDraft, string>> = {};
  if (!PREFERENCE_KEYS.includes(draft.key)) errors.key = "偏好类型无效";
  if (!draft.value.trim()) errors.value = "请填写内容";
  if (!preferenceAllowsScope(draft.key, draft.scopeKind)) errors.scopeKind = "偏好类型不支持该作用域";
  if (draft.scopeKind === "browser_fill" && !draft.domain.trim()) errors.domain = "浏览器作用域需要精确域名";
  if (draft.targetFingerprint.trim() &&
      !/^[0-9a-f]{64}$/u.test(draft.targetFingerprint.trim())) {
    errors.targetFingerprint = "目标指纹必须是 64 位十六进制值";
  }
  return errors;
}

export function preferenceInput(draft: PreferenceFormDraft): PreferenceMutationInputV1 {
  const value = isListKey(draft.key)
    ? draft.value.split(/[,，、\n]/u).map((item) => item.trim()).filter(Boolean)
    : draft.value.trim();
  return {
    key: draft.key, value, priority: Number(draft.priority),
    scope: {
      kind: draft.scopeKind,
      ...(draft.scopeKind === "browser_fill" && draft.domain.trim()
        ? { domain: draft.domain.trim().toLowerCase() } : {}),
      ...(draft.scopeKind !== "global" && draft.scopeKind !== "browser_fill" && draft.targetFingerprint.trim()
        ? { targetFingerprint: draft.targetFingerprint.trim() } : {}),
    },
  } as PreferenceMutationInputV1;
}

/** A value in the words of the interface; the user's own words stay as written. */
export function valueText(value: PreferenceValueV1): string {
  return Array.isArray(value) ? joinWords(value) : translate(PREFERENCE_VALUE_LABELS[value] ?? value);
}

export function keyText(key: PreferenceKeyV1): string {
  return translate(PREFERENCE_KEY_LABELS[key]);
}
