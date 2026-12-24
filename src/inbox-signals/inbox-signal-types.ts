export type ConnectedInboxProvider = "gmail" | "outlook";
export type InboxProvider = "browser_webmail" | ConnectedInboxProvider | "imap";
export type MailDirection = "received" | "sent";

export type ExternalSignalKind =
  | "application_confirmation" | "screening" | "interview_invite"
  | "interview_schedule" | "interview_change" | "offer" | "rejection"
  | "deadline" | "portal_action" | "risk_signal" | "other";

export interface InboxMessagePayloadV1 {
  version: 1;
  provider: InboxProvider;
  connectionId: string;
  sourceMessageId: string;
  internetMessageId: string | null;
  direction: MailDirection;
  directionEvidence?: string | null;
  sender: string;
  subject: string;
  receivedAt: string;
  /** The `Date` header: it also tells what day it was where the sender is. */
  sentDate?: string;
  bodyText: string;
  securityFlags?: string[];
}

export interface InboxCursorV1 {
  version: 1;
  ownerId: string;
  taskId: string;
  provider: InboxProvider;
  connectionId: string;
  cursor: string;
  updatedAt: string;
}

export interface ExternalSignalV1 {
  version: 1;
  id: string;
  ownerId: string;
  taskId: string;
  eventId: string;
  provider: InboxProvider;
  connectionId: string;
  sourceMessageId: string;
  sourceMessageHash: string;
  direction: MailDirection;
  sender: string;
  subject: string;
  receivedAt: string;
  kind: ExternalSignalKind;
  confidence: number;
  applicationId: string | null;
  rationale: string;
  evidenceQuotes: string[];
  securityFlags: string[];
  status: "classified" | "proposed" | "applied" | "ignored";
  contentHash: string;
  createdAt: string;
}

export interface MailConnection {
  id: string;
  provider: ConnectedInboxProvider;
  accountEmail: string;
  accessToken(): Promise<string>;
  /** The mail API refused this token although it has not run out, so it is not handed out again. */
  rejectAccessToken?(token: string): void;
}

export interface MailConnectionRegistry {
  get(connectionId: string): Promise<MailConnection>;
  list?(): Promise<Array<{
    id: string;
    provider: ConnectedInboxProvider;
    accountEmail: string;
  }>>;
}

export interface InboxIncrementalPage {
  messages: InboxMessagePayloadV1[];
  cursor: string;
}

export interface InboxIncrementalAdapter<Connection extends { provider: InboxProvider } = MailConnection> {
  readonly provider: Connection["provider"];
  /** Whether the saved position is in the middle of a listing, not at its end. */
  hasMore?(cursor: string): boolean;
  fetch(input: {
    connection: Connection;
    cursor: string | null;
    maxResults: number;
  }): Promise<InboxIncrementalPage>;
}
