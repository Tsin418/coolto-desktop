import type { AgentMessage, AgentTool } from "@earendil-works/pi-agent-core";

import type { AgentHarnessServices } from "../../../agent-task/agent-harness-services.js";
import type { CooltoAgent } from "../../../agent/coolto-agent.js";
import type { RequestInstructions } from "../../../agent/coolto-agent-types.js";
import { composeSystemPrompt } from "../../../agent/prompt/sections.js";
import { neededToolGroups, type TurnSignals } from "../../../agent/tool-group-intent.js";
import type { ToolGroupLoad, ToolGroupLoader } from "../../../tools/load-tools.js";
import { groupProvenBy, groupsAmong, groupsOfTool, isToolGroup, type ToolGroup } from "../../../tools/tool-groups.js";
import { textTokens } from "../context-compaction-tail.js";
import { userMessageTexts } from "../mail-connections/user-message-texts.js";
import {
  contextForChat, contextForManagedTask, toolsForConversationRun,
  type ConversationToolContext, type ManagedConversationToolScope,
} from "./conversation-tool-scope.js";

/** Earlier groups stay only while rules and tools leave most of the model's window to the talk. */
const INSTRUCTION_SHARE = 0.45;

export interface ConversationToolboxHost {
  conversationId: string;
  harness: Pick<AgentHarnessServices, "tasks" | "grants">;
  activeUrl(): string | null | undefined;
  hasWorkspace(): boolean;
  contextWindow(): number;
  agent(): CooltoAgent;
}

/**
 * The tools of one chat, in two steps. `toolsForConversationRun` says what the chat may use at
 * all; the groups say which part of that a request describes to the model. A group stays once it
 * was used: taking it away and back would cost the provider's cache of the whole conversation.
 */
export class ConversationToolbox implements ToolGroupLoader {
  #needed = new Set<ToolGroup>();
  /** In the order of their last use. */
  readonly #kept = new Set<ToolGroup>();
  #context: ConversationToolContext = "discovery";
  #runningTask = false;
  #allowed: AgentTool[] = [];

  public constructor(private readonly host: ConversationToolboxHost, private readonly all: () => AgentTool[]) {}

  /** `text` is what the user sent: a message that carries a mail gets fewer tools. */
  public readonly scope = async (text?: string, signals: TurnSignals = {}): Promise<void> => {
    const { harness, conversationId } = this.host;
    const task = await harness.tasks.findRunningByConversation(conversationId);
    const active = task ? await harness.grants.getActive(task.id) : undefined;
    const managed: ManagedConversationToolScope | false = task ? {
      capabilityProfile: task.capabilityProfile,
      allowedActions: active?.grant && !active.revocation ? active.grant.allowedActions : [],
    } : false;
    const agent = this.host.agent();
    // A managed task's capability profile is the authority. The prompt is renderer input and
    // must not be able to widen a task into another domain.
    this.#context = task ? contextForManagedTask(task.capabilityProfile)
      : contextForChat(text, this.host.activeUrl(), userMessageTexts(agent.getMessages()));
    this.#runningTask = Boolean(task);
    const wanted = neededToolGroups(text ?? "", {
      workspace: this.host.hasWorkspace(), pageOpen: this.#context === "browser_page", ...signals,
    });
    // The words of a mail are somebody else's; they do not choose what the chat carries on with.
    this.#needed = this.#context === "mail"
      ? new Set(["tracker", ...(wanted.has("jobs") ? ["jobs" as const] : [])]) : wanted;
    this.#keep(this.#needed);
    this.#allowed = toolsForConversationRun(this.all(), managed, this.#context);
    agent.setTools(this.#allowed);
  };

  public readonly describe = (tools: AgentTool[], messages: readonly AgentMessage[]): RequestInstructions => {
    if (this.#runningTask) {
      const groups = new Set([...groupsAmong(tools.map(({ name }) => name)), "tasks" as const]);
      return { systemPrompt: composeSystemPrompt({ groups, runningTask: true }), tools };
    }
    this.#keep(groupsUsedIn(messages));
    return this.#carrying(tools, this.#fitting(tools));
  };

  /** For tools that read a page or a link themselves. A background task has its own rules for that. */
  public readonly mayUse = (tool: string): boolean =>
    !this.#runningTask && this.#allowed.some(({ name }) => name === tool);

  public load(groups: readonly ToolGroup[]): ToolGroupLoad {
    const tools = this.#allowed;
    const available = new Set(groupsAmong(tools.map(({ name }) => name)));
    const loaded = [...new Set(groups)].filter((group) => available.has(group));
    const before = new Set(this.#carrying(tools, this.#fitting(tools)).tools);
    for (const group of loaded) this.#needed.add(group);
    this.#keep(loaded);
    return {
      loaded,
      addedToolNames: this.#carrying(tools, this.#fitting(tools)).tools
        .filter((tool) => !before.has(tool)).map(({ name }) => name),
      refused: groups.filter((group) => !available.has(group))
        .map((group) => ({ group, reason: this.#refusal(group) })),
    };
  }

  #keep(groups: Iterable<ToolGroup>): void {
    for (const group of groups) {
      this.#kept.delete(group);
      this.#kept.add(group);
    }
  }

  #carrying(tools: AgentTool[], groups: ReadonlySet<ToolGroup>): RequestInstructions {
    return {
      systemPrompt: composeSystemPrompt({ groups, canLoad: tools.some(({ name }) => name === "load_tools") }),
      tools: tools.filter(({ name }) => {
        const own = groupsOfTool(name);
        return own.length === 0 || own.some((group) => groups.has(group));
      }),
    };
  }

  /** Everything needed now, then what was used before, latest first, while there is room. */
  #fitting(tools: AgentTool[]): ReadonlySet<ToolGroup> {
    const available = new Set(groupsAmong(tools.map(({ name }) => name)));
    const chosen = new Set([...this.#needed].filter((group) => available.has(group)));
    const room = this.host.contextWindow() * INSTRUCTION_SHARE;
    for (const group of [...this.#kept].reverse()) {
      if (chosen.has(group) || !available.has(group)) continue;
      chosen.add(group);
      if (instructionTokens(this.#carrying(tools, chosen)) > room) chosen.delete(group);
    }
    return chosen;
  }

  #refusal(group: ToolGroup): string {
    if (this.#context === "after_mail") return "这个对话里放过邮件，不能再打开网页或创建后台任务。请用户新建一个对话再做这件事。";
    if (group === "browser") return "内置浏览器里没有打开网页。请用户先在内置浏览器打开目标网页，再发一条消息。";
    return "这个对话里暂时用不了这项能力。";
  }
}

function instructionTokens({ systemPrompt, tools }: RequestInstructions): number {
  return textTokens(systemPrompt + JSON.stringify(tools.map(
    ({ name, description, parameters }) => ({ name, description, parameters }))));
}

/** After a restart the transcript is what remembers which groups the chat worked with. */
function groupsUsedIn(messages: readonly AgentMessage[]): Set<ToolGroup> {
  const used = new Set<ToolGroup>();
  for (const message of messages) {
    if (message.role !== "assistant") continue;
    for (const part of message.content) {
      if (part.type !== "toolCall") continue;
      const asked: unknown = part.name === "load_tools" ? part.arguments.groups : undefined;
      for (const group of Array.isArray(asked) ? asked : [groupProvenBy(part.name)]) {
        if (!isToolGroup(group)) continue;
        used.delete(group);
        used.add(group);
      }
    }
  }
  return used;
}
