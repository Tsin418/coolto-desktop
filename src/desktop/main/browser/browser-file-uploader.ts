import type { WebContents } from "electron";
import { BrowserWindow, dialog } from "electron";
import type { FileUploadOutcome } from "../../../browser/types.js";
import { hostText } from "../host-language.js";

/** Browser file injection is host-only; page scripts never receive a path. */
export interface FileUploadResult { fileCount: number; }
export interface FileInputProbe { ok: boolean; reason?: string; accept: string; multiple: boolean; }
type BrowserDebugger = WebContents["debugger"];
interface CdpNode {
  nodeId: number;
  nodeName?: string;
  attributes?: string[];
  children?: CdpNode[];
  /** Only on a document node: the address it really shows now. */
  documentURL?: string;
  contentDocument?: CdpNode;
  shadowRoots?: CdpNode[];
}
interface DomDocument { root?: CdpNode; }
interface EvaluateResult { result?: { objectId?: string; value?: unknown }; exceptionDetails?: { text?: string }; }
interface FilePicker { pick(options: { accept: string; multiple: boolean }): Promise<string[]>; }

export async function probeFileInput(
  contents: WebContents,
  fillId: string,
  expectedOrigin?: string | null,
): Promise<FileInputProbe> {
  return withDebugger(contents, async (debuggerHandle) => {
    const expected = expectedOrigin === undefined
      ? contents.mainFrame?.origin ?? null : expectedOrigin;
    if (!mainFrameShows(contents, expected)) return refused("page_changed");
    const node = await findFileNode(debuggerHandle, fillId, expected);
    if (!node) return refused("element_not_found");
    const attrs = attributes(node);
    if ((node.nodeName ?? "").toUpperCase() !== "INPUT" || attrs.type?.toLowerCase() !== "file") {
      return refused("not_file_input");
    }
    if (attrs.disabled !== undefined) return refused("element_disabled");
    return { ok: true, accept: (attrs.accept ?? "").slice(0, 200), multiple: attrs.multiple !== undefined };
  });
}

export async function uploadFileInput(
  contents: WebContents,
  fillId: string,
  expectedOrigin: string | null,
  picker: FilePicker,
  registeredPaths?: readonly string[],
): Promise<FileUploadOutcome> {
  const probe = await probeFileInput(contents, fillId, expectedOrigin);
  if (!probe.ok) throw new Error(uploadReason(probe.reason));
  const paths = registeredPaths?.length ? [...registeredPaths] : await picker.pick({
    accept: probe.accept, multiple: probe.multiple,
  });
  if (paths.length === 0) return { cancelled: true };
  // A file the host names itself is held against what the field says it takes: a photo field gets no resume.
  if (registeredPaths?.length && takesPicturesOnly(probe.accept) && !paths.every((path) => PICTURE.test(path))) {
    throw new Error("这个文件栏只收图片，没有上传；简历请选另一个文件栏");
  }
  const result = await setFileInputFiles(contents, fillId, paths, expectedOrigin);
  return {
    cancelled: false,
    filenames: paths.map((path) => path.split(/[\\/]/u).pop() ?? path),
    fileCount: result.fileCount,
  };
}

const PICTURE = /\.(?:avif|bmp|gif|heic|jfif|jpe?g|png|svg|tiff?|webp)$/iu;

function takesPicturesOnly(accept: string): boolean {
  const kinds = accept.split(",").map((kind) => kind.trim()).filter(Boolean);
  return kinds.length > 0 && kinds.every((kind) => /^image\//iu.test(kind) || PICTURE.test(kind));
}

export function buildFileFilters(accept: string): { name: string; extensions: string[] }[] {
  const extensions = accept.split(",").map((token) => token.trim()).filter((token) => token.startsWith("."))
    // Dialog filters take a single, dot-free extension (".tar.gz" -> "gz"), as Electron requires.
    .map((token) => token.slice(token.lastIndexOf(".") + 1).toLowerCase()).filter(Boolean);
  const filters: { name: string; extensions: string[] }[] = [];
  if (extensions.length > 0) filters.push({ name: hostText("允许的文件"), extensions: [...new Set(extensions)] });
  filters.push({ name: hostText("所有文件"), extensions: ["*"] }); return filters;
}
export async function pickLocalFiles(parent: BrowserWindow | undefined, options: { accept: string; multiple: boolean }): Promise<string[]> {
  const properties: Array<"openFile" | "multiSelections"> = ["openFile"];
  if (options.multiple) properties.push("multiSelections");
  const result = parent ? await dialog.showOpenDialog(parent, { properties, filters: buildFileFilters(options.accept) })
    : await dialog.showOpenDialog({ properties, filters: buildFileFilters(options.accept) });
  if (result.canceled) return []; return options.multiple ? result.filePaths : result.filePaths.slice(0, 1);
}

export async function setFileInputFiles(
  contents: WebContents,
  fillId: string,
  filePaths: string[],
  expectedOrigin?: string | null,
): Promise<FileUploadResult> {
  if (filePaths.length === 0) throw new Error("未提供任何文件路径");
  return withDebugger(contents, async (debuggerHandle) => {
    const expected = expectedOrigin === undefined
      ? contents.mainFrame?.origin ?? null : expectedOrigin;
    if (!mainFrameShows(contents, expected)) throw new Error(uploadReason("page_changed"));
    const node = await findFileNode(debuggerHandle, fillId, expected);
    if (!node) throw new Error("目标元素不存在（element_not_found）");
    const attrs = attributes(node);
    if ((node.nodeName ?? "").toUpperCase() !== "INPUT" || attrs.type?.toLowerCase() !== "file") {
      throw new Error("目标不是原生 <input type=file>");
    }
    if (attrs.disabled !== undefined) throw new Error("目标文件输入框已禁用（element_disabled）");
    if (!mainFrameShows(contents, expected)) throw new Error(uploadReason("page_changed"));
    // Taken hold of first: many pages replace the input with the file's name the moment it is chosen.
    const resolved = await debuggerHandle.sendCommand("DOM.resolveNode", { nodeId: node.nodeId }) as { object?: { objectId?: string } };
    const objectId = resolved.object?.objectId;
    if (!objectId) throw new Error("无法获取文件输入框的 objectId");
    await debuggerHandle.sendCommand("DOM.setFileInputFiles", { nodeId: node.nodeId, files: filePaths });
    // The command fires input and change itself; repeating them made sites upload the file twice.
    const chosen = await debuggerHandle.sendCommand("Runtime.callFunctionOn", {
      objectId, returnByValue: true,
      functionDeclaration: "function () { return { ok: true, fileCount: this.files ? this.files.length : 0 }; }",
    }) as EvaluateResult;
    // A page that has taken the file over may empty the input again.
    return { fileCount: readFileCount(chosen, filePaths.length) || filePaths.length };
  });
}

async function findFileNode(
  debuggerHandle: BrowserDebugger, fillId: string, origin: string | null,
): Promise<CdpNode | null> {
  const document = await debuggerHandle.sendCommand("DOM.getDocument", { depth: -1, pierce: true }) as DomDocument;
  return document.root ? findNode(document.root, fillId, origin) : null;
}
/**
 * Searches the page and its own-site frames. Frames of other sites (captcha, statistics) are on
 * almost every application page: they are left out, not a reason to refuse the page's own field.
 */
function findNode(node: CdpNode, fillId: string, origin: string | null): CdpNode | null {
  if (attributes(node)["data-fill-id"] === fillId) return node;
  for (const child of [...(node.children ?? []), ...(node.shadowRoots ?? [])]) {
    const found = findNode(child, fillId, origin); if (found) return found;
  }
  if (node.contentDocument && sameOriginFrame(node, origin)) {
    return findNode(node.contentDocument, fillId, origin);
  }
  return null;
}
function sameOriginFrame(frame: CdpNode, origin: string | null): boolean {
  const sandbox = attributes(frame).sandbox;
  if (!origin || sandbox !== undefined && !/(?:^|\s)allow-same-origin(?:\s|$)/iu.test(sandbox)) return false;
  // Not the src attribute: a frame can have been sent elsewhere since.
  const url = frame.contentDocument?.documentURL ?? "";
  if (url === "" || url === "about:blank" || url === "about:srcdoc") return true;
  try { return new URL(url).origin === origin; } catch { return false; }
}
function mainFrameShows(contents: WebContents, origin: string | null): boolean {
  const main = contents.mainFrame;
  return Boolean(main && origin && !main.isDestroyed() && !main.detached && main.origin === origin);
}
function refused(reason: string): FileInputProbe {
  return { ok: false, reason, accept: "", multiple: false };
}
function attributes(node: CdpNode): Record<string, string> {
  const result: Record<string, string> = {};
  for (let index = 0; index + 1 < (node.attributes?.length ?? 0); index += 2) {
    const name = node.attributes![index]; const value = node.attributes![index + 1];
    if (name && value !== undefined) result[name] = value;
  }
  return result;
}
async function withDebugger<T>(contents: WebContents, operation: (debuggerHandle: BrowserDebugger) => Promise<T>): Promise<T> {
  const debuggerHandle = contents.debugger; const owned = !debuggerHandle.isAttached();
  if (owned) debuggerHandle.attach("1.3");
  try {
    await debuggerHandle.sendCommand("DOM.enable"); await debuggerHandle.sendCommand("Runtime.enable");
    return await operation(debuggerHandle);
  } finally {
    if (owned && debuggerHandle.isAttached()) {
      try { debuggerHandle.detach(); } catch { /* best effort */ }
    }
  }
}
function uploadReason(reason: string | undefined): string {
  if (reason === "element_not_found") return "目标元素不存在（element_not_found）";
  if (reason === "not_file_input") return "目标不是原生 <input type=file>，无法上传；请提示用户手动上传附件";
  if (reason === "page_changed") return "页面已跳转到其他网站，未上传文件；请重新观察页面";
  if (reason === "element_disabled") return "目标文件输入框已禁用（element_disabled）";
  return reason ?? "文件上传失败";
}
function readFileCount(result: EvaluateResult, fallback: number): number {
  const value = result.result?.value;
  if (value && typeof value === "object" && "error" in value && typeof value.error === "string") throw new Error(value.error);
  if (value && typeof value === "object" && "fileCount" in value && typeof value.fileCount === "number") return value.fileCount;
  return fallback;
}
