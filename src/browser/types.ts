export interface PageFormField {
  label: string;
  name: string;
  inputType: string;
  placeholder: string;
  required: boolean;
}

export interface PageSnapshot {
  url: string;
  title: string;
  metaDescription: string;
  ogTitle: string;
  ogDescription: string;
  text: string;
  textTruncated: boolean;
  formFields: PageFormField[];
  /** Main headings, and what the page says about its job for machines (JSON-LD). Only read, never trusted. */
  headings?: string[];
  jobData?: string[];
}

/**
 * B2: 只读读取当前浏览器活跃标签页内容的能力。
 * 由浏览器子系统（BrowserWindowManager）实现，供 extract_page 工具消费。
 * 只暴露读能力，收窄工具能力面，保持与浏览器子系统解耦。
 */
export interface BrowserPageReader {
  readActivePage(): Promise<PageSnapshot>;
}

/**
 * B3: 可操作元素的稳定摘要。tagElements 注入 data-fill-id 后返回，
 * 写原语通过 fillId 定位元素。label/placeholder/currentValue 是不可信数据。
 */
export interface FormElementSummary {
  fillId: string;
  elementType:
    | "input"
    | "textarea"
    | "select"
    | "button"
    | "a"
    | "contenteditable"
    | "other";
  inputType?: string;
  role?: string;
  text?: string;
  label: string;
  placeholder: string;
  /** Also from a star beside the name or in the style sheet, as most forms mark it. */
  required: boolean;
  currentValue?: string;
  checked?: boolean;
  /** Typing is not possible: the value comes from a list or a calendar. */
  readOnly?: boolean;
  /** Entries of a native list; `optionCount` when there are more than are listed. */
  options?: string[];
  optionCount?: number;
  /** Heading of the block, with its number when the page repeats the block. */
  section?: string;
  /** What the page explains about the field. */
  hint?: string;
  /** What the page itself says is wrong with the value. */
  problem?: string;
}

/** What the page tried on its own after a press or an answer, and was kept from. The address is page data. */
export interface PageHeldBack {
  /** Send a form, leave for another page, or open a new window. Handing in the application is `stopped`. */
  what: "form" | "page" | "window";
  address?: string;
}

/** What the page shows after a write. All texts are page data. */
export interface FieldWriteOutcome {
  label: string;
  shown: string;
  problem: string;
  /** Fields that appeared because of the answer. */
  newFields: number;
  /** The start of a date range: the page keeps it only once the end is chosen too. */
  waiting?: boolean;
  /** Entries the page suggested, none of which says the value: the typed text was kept. */
  offered?: string[];
  /** The page wanted to send the application because of the answer, and was held back. */
  stopped?: boolean;
  held?: PageHeldBack;
}

/** A required question without an answer; `personal` ones are for the user alone. */
export interface OpenField {
  label: string;
  personal: boolean;
  /** Where it stands on the page, so the user can be taken there. */
  fillId?: string;
  /**
   * Without one: required and still empty. `yours`: only the user answers it. `missed`: could not be
   * filled. `changed`: the page changed the answer after it was written. `decide`: the assistant leaves
   * the answer to the user. `kept`: something else was there already, and stayed. `empty`: not required.
   */
  reason?: "yours" | "missed" | "changed" | "decide" | "kept" | "empty";
  /** What the page shows now in a `changed` field; page data. */
  shown?: string;
}

export interface PageObservationNotes {
  /** Addresses of forms from another site inside this page; their content cannot be read here. */
  foreignFrames: string[];
}

/**
 * B3: 写权限闸门授予/收回结果。message 用于返回给 Agent 的解释文本。
 */
export type WriteAccessCheck =
  | { ok: true }
  | { ok: false; message: string };

/**
 * B4: 每一次成功的写原语记录。fillLog 用于 Overlay 审核阶段
 * 逐项展示给用户以及全部拒绝时还原原值。click/scroll 不入 log。
 */
export interface BrowserFieldWriteRecord {
  fillId: string;
  label: string;
  elementType:
    | "input"
    | "textarea"
    | "select"
    | "checkbox"
    | "radio"
    | "contenteditable"
    /** Picked in the page's own menu or calendar: only the user can change it back. */
    | "choice";
  valueBefore: string;
  valueAfter: string;
  writtenAt: string;
  /** What the page says against the value. */
  problem?: string;
}

/**
 * B5: 文件上传结果。cancelled = 用户在系统文件选择框点了取消（非错误）。
 * uploaded 时携带选中的文件名（展示用）与实际注入的文件数。
 */
export type FileUploadOutcome =
  | { cancelled: true }
  | { cancelled: false; filenames: string[]; fileCount: number; /** As with a written field. */ stopped?: boolean };

/** B4: Overlay 逐字段决策。pending = 尚未处理；accepted/rejected 由用户点击产生。 */
export type FieldReviewDecision = "pending" | "accepted" | "rejected";

/** B4: Overlay 结束时的最终结果，供渲染进程呈现「已接受 X / 已拒绝 Y」。 */
export interface ReviewOutcome {
  action: "accepted" | "rejected" | "mixed";
  acceptedCount: number;
  rejectedCount: number;
  /** What was still the user's to do when the answers were checked. */
  left?: { count: number; names: string[] };
}

/** B4: 验证码/滑块检测特征。命中则通知 Agent 暂停并提示用户手动通过。 */
export interface CaptchaDetection {
  kind: "recaptcha" | "hcaptcha" | "geetest" | "slider" | "image" | "unknown";
  detail?: string;
}

/**
 * B3: 页面操作能力。BrowserWindowManager 实现，供 browser_* 写工具消费。
 * 写原语受主进程写权限闸门约束，未授予时以 isError 文本形式告知 Agent。
 * 页面 DOM 内容（label/文本）视为不可信数据。
 */
/** `picked`: an answer button or card that is chosen already; pressing it could take the answer back. */
export type BrowserFieldKind = "text" | "list" | "check" | "button" | "picked" | "action" | "file" | "missing";

/** The write access that comes with the user's own click on "fill in this form". */
export interface BrowserFillConsentPort {
  /** Once per click: true when the ticket was good for the page as it is now. */
  redeem(ticket: string, conversationId: string): boolean;
  /** `ticket`: the one the answer was started with; it does not outlive that answer. */
  runEnded(conversationId: string, stopped: boolean, ticket?: string, how?: "quiet" | "unasked"): void;
  /** The user stopped: nothing more is written from this moment on. */
  stop(): void;
  /** The user accepted a card of the fill this chat was in the middle of. */
  goOn(conversationId: string): boolean;
}

export interface BrowserPageOperator {
  fillConsent?: BrowserFillConsentPort;
  /** 主进程 write-enable 标志位查询；工具执行前均检查此位。 */
  isWriteAccessGranted(): boolean;
  subscribeState(listener: () => void): () => void;
  /**
   * 由 approval executor 在用户确认后调用；绑定当前活跃标签 + origin，
   * 空闲超时或导航到新 origin 时自动收回。
   */
  grantWriteAccess(reason: string): void;
  /** 当前活跃标签与 origin；写权限审批在申请时记录、接受时核对。无活跃标签返回 null。 */
  activeWriteTarget?(): { tabId: string; origin: string | null; title?: string } | null;
  revokeWriteAccess(cause: string): void;
  /** Ends writing too, but keeps what was written for the user to check. */
  endWriteAccess?(): void;
  /** 写原语调用前统一检查；返回 { ok:false, message } 时应作为 isError 返回。 */
  checkWriteAccess(): WriteAccessCheck;

  tagElements(preferredText?: string): Promise<FormElementSummary[]>;
  readObservationNotes?(): Promise<PageObservationNotes>;
  fieldKind?(fillId: string): Promise<BrowserFieldKind>;
  fillField(fillId: string, value: string): Promise<FieldWriteOutcome | void>;
  /** Native lists, lists and cascades a page draws itself, and calendars. */
  selectOption(fillId: string, value: string): Promise<FieldWriteOutcome | void>;
  setChecked(fillId: string, checked: boolean): Promise<FieldWriteOutcome | void>;
  /** openedTabIds：点击期间页面新开的后台标签页（弹窗不会抢走当前标签页）；openedUrl：按链接打开了申请表。 */
  clickElement(fillId: string): Promise<{ openedTabIds: string[]; openedUrl?: string; stopped?: boolean; held?: PageHeldBack; /** What to say about a button that is the user's now. */ left?: string }>;
  scrollTo(fillId: string): Promise<void>;
  /**
   * B5: 向原生 `<input type=file>` 上传本地文件。弹出系统文件选择框让用户
   * 手动选取（Agent 不能自行指定任意本地路径），选中后经 CDP 注入。
   * 用户取消选择时返回 { cancelled: true }，不视为错误。
   */
  uploadFile(
    fillId: string,
    registeredPaths?: readonly string[],
  ): Promise<FileUploadOutcome>;
  /** The page's own name for a file field; shown on the card that asks to upload. */
  readFileFieldLabel?(fillId: string): Promise<string>;

  /**
   * B4: 审核阶段控制。enterReview 前 fillLog 必须非空；进入后 gate 转为
   * reviewing，任何新的写原语调用返回 isError；exitReview 清空 fillLog 与
   * reviewing 标志。isReviewing/getFillLog 供主进程编排 Overlay 使用。
   */
  isReviewing(): boolean;
  getFillLog(): BrowserFieldWriteRecord[];
  /** Required questions that are still unanswered, for the user to finish by hand. */
  readOpenFields?(): Promise<OpenField[]>;
  enterReview(openFields?: readonly OpenField[]): void;
  exitReview(): void;
}

/** Whether the write access of the page belongs to the chat whose card is being answered. */
export interface BrowserAccessOwner {
  holds(): boolean;
  claim(): void;
}
