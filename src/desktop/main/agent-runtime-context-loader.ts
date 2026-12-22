import type { AgentContextFactory } from "./agent-context-factory.js";
import type { ConversationAgentContext } from "./agent-runtime-context.js";
import type { ConversationStore } from "./conversation-store.js";
import type { ResumeDraftService } from "./resume-drafts/resume-draft-service.js";
import type { ResumeProfilePreferenceBinding } from "../../resume/workspace/profile-preference-binding.js";
import { preferenceDecisionHash } from "./profile-preference-context.js";
import { restoreUndecidedJobs } from "./undecided-jobs-card.js";
import { restoreLatestInProgressResume } from "./resume-drafts/resume-conversation-restorer.js";

export class AgentRuntimeContextStore {
  readonly #contexts = new Map<string, ConversationAgentContext>();
  readonly #pending = new Map<string, Promise<ConversationAgentContext>>();
  readonly #contextFactory: AgentContextFactory;
  readonly #store: ConversationStore;
  readonly #resumeDrafts: ResumeDraftService;
  readonly #requireCloudBusinessAccess: () => void;

  public constructor(options: {
    contextFactory: AgentContextFactory;
    store: ConversationStore;
    resumeDrafts: ResumeDraftService;
    requireCloudBusinessAccess?(): void;
  }) {
    this.#contextFactory = options.contextFactory;
    this.#store = options.store;
    this.#resumeDrafts = options.resumeDrafts;
    this.#requireCloudBusinessAccess = options.requireCloudBusinessAccess ?? (() => undefined);
  }

  public get(conversationId: string): ConversationAgentContext | undefined {
    return this.#contexts.get(conversationId);
  }

  /**
   * Concurrent first loads of one conversation (an Agent task wake plus a user
   * send right after launch) share one in-flight load. Separate loads would each
   * build a context and the slower one would replace the cached transcript.
   */
  public async load(conversationId: string): Promise<ConversationAgentContext> {
    this.#requireCloudBusinessAccess();
    const existing = this.#contexts.get(conversationId);
    if (existing) return existing;
    const inFlight = this.#pending.get(conversationId);
    if (inFlight) return inFlight;
    const loading: Promise<ConversationAgentContext> = this.#build(conversationId)
      .then((context) => {
        // clear() dropped this load: a newer load owns the cache entry now.
        if (this.#pending.get(conversationId) !== loading) throw new Error("对话上下文已重置，请重试");
        this.#contexts.set(conversationId, context);
        return context;
      })
      .finally(() => {
        // Settled loads leave the map, so a failed load can be retried.
        if (this.#pending.get(conversationId) === loading) this.#pending.delete(conversationId);
      });
    this.#pending.set(conversationId, loading);
    return loading;
  }

  /** Drops cached contexts and in-flight loads (one conversation, or all of them). */
  public clear(conversationId?: string): void {
    if (conversationId === undefined) {
      this.#contexts.clear();
      this.#pending.clear();
      return;
    }
    this.#contexts.delete(conversationId);
    this.#pending.delete(conversationId);
  }

  async #build(conversationId: string): Promise<ConversationAgentContext> {
    const context = this.#contextFactory.create(conversationId);
    const [messages, detail] = await Promise.all([
      this.#store.loadMessages(conversationId),
      this.#store.get(conversationId),
    ]);
    context.agent.replaceMessages(messages);
    await restoreLatestInProgressResume(
      detail.resumeArtifacts,
      this.#resumeDrafts,
      {
        ...context,
        profilePreferenceContext: () => readProfilePreferenceBinding(context),
      },
    ).catch(() => false);
    await context.refreshProfilePreferenceContext?.();
    await restoreUndecidedJobs(context, conversationId, this.#store);
    return context;
  }
}

/** With the version of the local profile: a binding without it never matches a saved draft. */
export async function readProfilePreferenceBinding(
  context: Pick<ConversationAgentContext, "refreshProfilePreferenceContext" | "profilePreferenceAuthority">,
): Promise<ResumeProfilePreferenceBinding> {
  const authority = context.refreshProfilePreferenceContext
    ? await context.refreshProfilePreferenceContext()
    : context.profilePreferenceAuthority;
  if (!authority) throw new Error("Profile/Preference context unavailable");
  return {
    profileEntityVersion: authority.profileVersion,
    ...(authority.profileLocalVersion === undefined ? {} : {
      profileLocalVersion: authority.profileLocalVersion,
    }),
    targetFingerprint: authority.targetFingerprint,
    preferenceResolutionHash: authority.resolutionHash,
    preferenceDecisionHash: preferenceDecisionHash(authority.resolution),
    explainability: {
      appliedKeys: authority.resolution.applied.map((item) => item.key),
      overriddenCount: authority.resolution.overridden.length,
      conflictCount: authority.resolution.conflicts.length,
    },
  };
}
