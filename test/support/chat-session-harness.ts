// The real useChatSession composable on a scripted desktop API.
import { register } from "node:module";

import type { ChatMessage, ConversationDetail, ConversationSummary } from "../../src/desktop/shared/types.js";
import { mountComposable } from "./renderer-mount.js";

// The chat session pulls in renderer modules that import `@desktop/*` at runtime.
const shared = new URL("../../src/desktop/shared/", import.meta.url).href;
register(`data:text/javascript,${encodeURIComponent(`export async function resolve(specifier, context, next) {
  if (specifier.startsWith("@desktop/")) {
    return next(${JSON.stringify(shared)} + specifier.slice("@desktop/".length) + ".ts", context);
  }
  return next(specifier, context);
}`)}`);

type Listener = (conversationId: string, event: unknown) => void;
export interface ChatCard { createdAt?: string; generatedAt?: string; anchorMessageId?: string }
export interface ChatSession {
  conversations: { value: ConversationSummary[] };
  current: { value: ConversationDetail | undefined };
  runError: { value: string | undefined };
  dialog: { value: unknown };
  jdArtifacts: { value: ChatCard[] };
  matchReports: { value: ChatCard[] };
  createConversation(): Promise<void>;
  selectConversation(id: string): Promise<void>;
  send(text: string): Promise<void>;
  retry(): Promise<void>;
  refreshConversationList(): Promise<void>;
  openDialog(mode: "rename" | "delete", conversation: ConversationSummary): void;
  confirmDialog(value?: string): Promise<void>;
}

export const at = (second: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, second)).toISOString();
export const message = (role: ChatMessage["role"], second: number, content: string): ChatMessage =>
  ({ id: `${role}-${second}`, role, content, createdAt: at(second) });
export const conversation = (id: string, messages: ChatMessage[] = []) =>
  ({ id, title: id, messages } as unknown as ConversationDetail);
export const summary = (id: string, title = id) =>
  ({ id, title, messageCount: 1, updatedAt: at(0) }) as unknown as ConversationSummary;

const listeners = new Set<Listener>();
const methods = () => ({
  conversations: {
    list: async () => [summary("A"), summary("B")],
    get: async (id: string) => conversation(id),
    create: async () => conversation("new"),
    delete: async (_id: string): Promise<void> => undefined,
    rename: async (input: { conversationId: string; title: string }) => summary(input.conversationId, input.title),
  },
  agent: {
    onEvent: (listener: Listener) => { listeners.add(listener); return () => listeners.delete(listener); },
    prompt: async (input: { conversationId: string }) => conversation(input.conversationId),
    resolveApproval: async (input: { conversationId: string }) => conversation(input.conversationId),
    cancel: async () => undefined,
  },
  // Not open yet: each test loads the conversations it needs itself.
  data: { recovery: { check: async () => ({ problem: "unknown" }) } },
});
// The renderer keeps the first `window.coolto` it sees, so there is only one.
const api = methods();
(globalThis as unknown as { window: unknown }).window = { coolto: api };

/** The scripted desktop API with default methods; tests replace single ones. */
export function installChatApi() {
  Object.assign(api, methods());
  const emit = (id: string, event: unknown) => { for (const listener of listeners) listener(id, event); };
  return { api, emit };
}

// Renderer modules use bundler resolution; a non-literal specifier keeps them
// out of the Node tsc program while tsx still loads the real composable.
const sessionModule = "../../src/desktop/renderer/src/chat/use-chat-session.js";

export async function mountChatSession(report?: (message: string) => void): Promise<{ chat: ChatSession; unmount(): void }> {
  const { useChatSession } = (await import(sessionModule)) as {
    useChatSession(workspace: unknown, report?: (message: string) => void): ChatSession;
  };
  const workspace = { loadDrafts: async () => undefined, refreshActive: async () => undefined, clear: () => undefined };
  const view = mountComposable(() => useChatSession(workspace, report));
  // The start has settled: when it ends without open data it clears the chat, tests included.
  await new Promise((resolve) => setTimeout(resolve, 0));
  return { chat: view.result, unmount: view.unmount };
}
