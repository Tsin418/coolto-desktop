import { normalizePreferenceValue, preferenceAllowsScope } from "../../../preference/key-registry.js";
import { normalizeScope } from "../../../preference/normalizer.js";
import type { PreferenceMutationInputV1 } from "../../../preference/types.js";

export function normalizeInput(input: PreferenceMutationInputV1): PreferenceMutationInputV1 {
  const scope = normalizeScope(input.scope);
  if (!preferenceAllowsScope(input.key, scope.kind)) throw new Error("Preference key 不支持该作用域");
  if (!Number.isInteger(input.priority) || input.priority < 0 || input.priority > 100) throw new Error("Preference priority 必须是 0 到 100 的整数");
  return {
    key: input.key, value: normalizePreferenceValue(input.key, input.value), scope,
    priority: input.priority, source: input.source ?? "explicit_user",
    sourceSuggestionHash: input.sourceSuggestionHash ?? null,
  };
}

export function normalizePartialInput(input: Partial<PreferenceMutationInputV1> & { status?: "active" | "disabled" }): Partial<PreferenceMutationInputV1> & { status?: "active" | "disabled" } {
  const result = { ...input };
  if (input.key !== undefined || input.value !== undefined || input.scope !== undefined) {
    if (!input.key || input.value === undefined || !input.scope) throw new Error("更新 Preference 必须同时提供 key、value、scope");
    const normalized = normalizeInput({
      key: input.key, value: input.value, scope: input.scope, priority: input.priority ?? 0,
      ...(input.source === undefined ? {} : { source: input.source }),
      ...(input.sourceSuggestionHash === undefined ? {} : { sourceSuggestionHash: input.sourceSuggestionHash }),
    });
    if (input.priority === undefined) {
      const { priority: _priority, ...withoutPriority } = normalized;
      Object.assign(result, withoutPriority);
    } else {
      Object.assign(result, normalized);
    }
  }
  if (input.priority !== undefined && (!Number.isInteger(input.priority) || input.priority < 0 || input.priority > 100)) throw new Error("Preference priority 必须是 0 到 100 的整数");
  return result;
}
