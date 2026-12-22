import { resolveAiProviderConfig } from "../ai-provider-runtime.js";
import type { AppConfig } from "../config.js";
import { createOpenAiCompatibleDependencies } from "./openai-compatible-runtime.js";
import type { AgentDependencies } from "./create-agent.js";

/** Open-source Desktop talks to the user-supplied OpenAI-compatible endpoint. */
export function createConfiguredModelDependencies(
  config: Pick<AppConfig, "modelId">,
  _getSessionToken?: () => string,
): AgentDependencies {
  const provider = resolveAiProviderConfig();
  return createOpenAiCompatibleDependencies(
    config.modelId || provider.modelId,
    provider.baseUrl,
    () => provider.apiKey,
    provider.contextWindow,
  );
}

/**
 * Model access of a conversation that outlives changes in Settings. Each turn takes the
 * saved address, model, key and limits as one set and keeps it to its end, compaction and
 * recovery included, so a save never splits a turn and never pairs a key with another address.
 */
export class TurnModelDependencies implements AgentDependencies {
  #adopted = adoptSavedProvider();
  #adoptedTurn: object | undefined;
  #currentTurn: () => object | undefined = () => undefined;

  /** `currentTurn` identifies the running turn; the host's per-run Stop signal does. */
  public follow(currentTurn: () => object | undefined): void {
    this.#currentTurn = currentTurn;
  }

  public get model(): AgentDependencies["model"] { return this.#dependencies().model; }
  public get models(): NonNullable<AgentDependencies["models"]> { return this.#dependencies().models!; }

  /** pi hands over the model it was created with; the turn's own one is what counts. */
  public readonly streamFn: AgentDependencies["streamFn"] = (_model, context, options) => {
    const { model, streamFn } = this.#dependencies();
    return streamFn(model, context, options);
  };

  #dependencies(): AgentDependencies {
    const turn = this.#currentTurn();
    if (!turn || turn !== this.#adoptedTurn) {
      this.#adopted = adoptSavedProvider();
      this.#adoptedTurn = turn;
    }
    return this.#adopted;
  }
}

function adoptSavedProvider(): AgentDependencies {
  return createConfiguredModelDependencies({ modelId: "" });
}
