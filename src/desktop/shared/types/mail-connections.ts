import type { ApplicationOffer } from "../../../tracker/offer.js";
import type { NoticeCheckRequest, NoticeCheckView, NoticeSaveResult, NoticeUndoResult } from "./notices.js";

export type MailConnectionProvider = "gmail" | "outlook";

export interface MailConnectionView {
  id: string;
  provider: MailConnectionProvider;
  accountEmail: string;
  scopes: string[];
  connectedAt: string;
  /** The provider ended the access, or it belongs to a client ID that was replaced. */
  needsReconnect?: boolean;
}

export interface MailProviderView {
  provider: MailConnectionProvider;
  configured: boolean;
  requiredReadScope: "gmail.readonly" | "Mail.Read";
  sendPermissionRequested: false;
  /** A connection saved before can no longer be read. */
  lost?: boolean;
  /** Where the OAuth client comes from: entered in Settings, or a developer's environment. */
  source: "saved" | "environment" | "none";
  clientId: string | null;
  /** The secret itself never leaves the main process. */
  hasClientSecret: boolean;
}

export interface MailClientInput {
  clientId: string;
  /** Google issues one for desktop clients. Empty keeps the saved one of the same client. */
  clientSecret?: string;
}

export interface MailDisconnectResult {
  provider: MailConnectionProvider;
  /** False when the provider could not be told: the access then ends on its account page. */
  accessRevoked: boolean;
}

export interface MailConnectionsDesktopApi {
  providers(): Promise<MailProviderView[]>;
  list(): Promise<MailConnectionView[]>;
  connect(provider: MailConnectionProvider): Promise<MailConnectionView>;
  /** Gives up a sign-in that waits for the browser. */
  cancelConnect(): Promise<void>;
  disconnect(connectionId: string): Promise<MailDisconnectResult>;
  saveClient(provider: MailConnectionProvider, input: MailClientInput): Promise<void>;
  removeClient(provider: MailConnectionProvider): Promise<void>;
  /** The text of an .eml file the user picked or dropped; the file is not kept. */
  readMailFile(bytes: Uint8Array): Promise<string>;
  /** Reads a pasted notice on this computer; no model is asked and nothing is written. */
  checkNotice(request: NoticeCheckRequest): Promise<NoticeCheckView>;
  /** Writes what the last check showed, after the user pressed Save. */
  saveNotice(updateId: string, offer?: ApplicationOffer): Promise<NoticeSaveResult>;
  /** Takes back everything one save wrote, or nothing of it. */
  undoNotice(undoId: string): Promise<NoticeUndoResult>;
}
