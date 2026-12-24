import { createRequire } from "node:module";

import { readableParseError } from "./file-parse-errors.js";
import { MAX_MATERIAL_CHARS, tooMuchText, unpacksTooLarge } from "./material-limits.js";
import { extractLayoutText } from "./pdf-layout.js";
import { pageHasUnreadableContent } from "./pdf-page-content.js";
import { lowestText, withoutRunningEdges } from "./pdf-page-edges.js";
import { pdfUnpacksTooLarge } from "./pdf-size-limit.js";
import { pdfjsDataOptions } from "./pdfjs-data-paths.js";
import { ensurePdfEnvironment, loadPdfjs } from "./pdfjs-environment.js";

// 主进程代码在发布构建里由原生保护模块经 vm 执行（protect-main-bundle），
// vm 上下文不支持 dynamic import()（报 "A dynamic import callback was not
// specified"）；require 由加载器真实传入，因此按需加载必须走 createRequire。
const nodeRequire = createRequire(import.meta.url);

/** The text of every page; `unreadable` marks a page that holds something, but no text. */
export async function parsePdfPages(
  filename: string,
  content: Buffer,
): Promise<Array<{ text: string; unreadable: boolean }>> {
  if (pdfUnpacksTooLarge(content)) throw unpacksTooLarge(filename);
  await ensurePdfEnvironment();
  const { getDocument, OPS } = loadPdfjs(nodeRequire);
  const loadingTask = getDocument({
    data: new Uint8Array(content),
    ...pdfjsDataOptions((id) => nodeRequire.resolve(id)),
  });
  const document = await loadingTask.promise.catch((error: unknown) => {
    throw readableParseError("pdf", filename, content, error);
  });
  const pages: Array<{ text: string; lowest: number; unreadable: boolean }> = [];
  let charCount = 0;

  try {
    if (document.numPages > 50) throw new Error("PDF 页数超过 50 页上限");
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const textContent = await page.getTextContent();
      const text = extractLayoutText(textContent);
      charCount += text.trim().length;
      if (charCount > MAX_MATERIAL_CHARS) throw tooMuchText();
      // 空白页（分页符、封底）没有可识别的内容，不能因此把整份文本 PDF 当成扫描件。
      pages.push({ text, lowest: lowestText(textContent.items), unreadable: !text.trim() && await pageHasUnreadableContent(page, OPS) });
    }
  } finally {
    await loadingTask.destroy();
  }

  const texts = withoutRunningEdges(pages.map(({ text }) => text), pages.map(({ lowest }) => lowest));
  return pages.map(({ unreadable }, index) => ({ text: texts[index]!, unreadable }));
}
