import type { AgentMessage } from "@earendil-works/pi-agent-core";

import { resolvePreferences } from "../../../preference/resolution.js";
import type { PreferenceResolutionApplied, PreferenceValueV1 } from "../../../preference/types.js";
import { isProfileRule } from "./profile-rules.js";
import type { ResumeDefaults } from "../profile-preference-context.js";
import type { ConversationAgentContext } from "../agent-runtime-context.js";

const TAG = "confirmed_preferences";
const BLOCK = new RegExp(`<${TAG}>[\\s\\S]*?</${TAG}>`, "gu");

type PreferenceContext = Partial<Pick<ConversationAgentContext,
  "preferences" | "preferenceSuggestions" | "profilePreferenceAuthority">>;

/**
 * Gives the model the user's confirmed habits with the next message, so that they shape the
 * next resume or job search without a tool call. The transcript remembers what was told:
 * the block comes again only when a preference changed or compaction dropped it.
 */
export async function preferenceNotice(
  context: PreferenceContext,
  conversationId: string,
  transcript: readonly AgentMessage[],
): Promise<string> {
  // Preferences that cannot be read right now must not stop the user's message.
  const applied = await appliedPreferences(context, conversationId).catch(() => undefined);
  if (!applied) return "";
  const told = transcript.flatMap((message) => message.role === "user"
    ? textOf(message.content).match(BLOCK) ?? [] : []).at(-1);
  const defaults = profileDefaults(context.profilePreferenceAuthority?.resumeDefaults, applied);
  if (!applied.length && !defaults.length && !told) return "";
  const block = preferenceBlock(applied, defaults);
  if (block === told) return "";
  await Promise.all(applied.filter(({ preferenceId }) => !isProfileRule(preferenceId))
    .map((item) => context.preferenceSuggestions?.recordUse(item.preferenceId)))
    .catch(() => undefined);
  return `\n\n${block}`;
}

async function appliedPreferences(
  { preferences, profilePreferenceAuthority: authority }: PreferenceContext,
  conversationId: string,
): Promise<PreferenceResolutionApplied[]> {
  if (!preferences || !authority) return [];
  const saved = await preferences.listPreferences();
  const { ownerId } = authority.resolution.context;
  return (["resume", "job_search"] as const).flatMap((taskScope) => resolvePreferences({
    preferences: saved,
    context: {
      ownerId, sessionId: conversationId, turnId: "message", actionId: "message",
      taskScope, targetFingerprint: authority.targetFingerprint, domain: null,
    },
    now: new Date().toISOString(),
  }).applied.filter(({ key }) => key.startsWith(`${taskScope}.`)));
}

/** The standard values say nothing the model would not do anyway, so they are left out. */
function profileDefaults(
  defaults: ResumeDefaults | undefined,
  applied: readonly PreferenceResolutionApplied[],
): string[] {
  const { language, style } = defaults ?? {};
  return [
    ...language && language !== "zh-CN" ? [`- resume.language: ${valueText("", language)}`] : [],
    ...style && style !== "standard" && !applied.some(({ key }) => key === "resume.tone")
      ? [`- resume.tone: ${valueText("", style)}`] : [],
  ];
}

function preferenceBlock(
  applied: readonly PreferenceResolutionApplied[],
  defaults: readonly string[],
): string {
  const lines = [
    ...applied.map(({ key, value }) => `- ${key}: ${valueText(key, value)}`), ...defaults,
  ];
  return [
    `<${TAG}>`,
    ...lines.length ? lines : ["none: the user removed or disabled every preference told before"],
    "The user confirmed these habits. Follow resume.* whenever you write resume text and job_search.* whenever you look for or compare jobs. resume.avoid_terms are words that must not appear in resume text; resume.language is the language of a new resume. What the user asks for in a message wins over them for that request.",
    `</${TAG}>`,
  ].join("\n");
}

/** Values are the user's own words: they stay on one line and cannot close the block. */
function valueText(key: string, value: PreferenceValueV1): string {
  const items = (Array.isArray(value) ? value : [value]).map((item) => item.replace(/[<>\s]+/gu, " ").trim());
  return items.join(key === "job_search.location_priority" ? " > " : "、");
}

function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  return Array.isArray(content) ? content.map((part) =>
    (part as { type?: string; text?: string }).type === "text" ? (part as { text: string }).text : "").join("\n") : "";
}
