import { createHash } from "node:crypto";

import type { BrowserPageReader } from "../browser/types.js";
import { chunkMaterialText, MAX_MATERIAL_CHARS } from "../files/parse-selected-file.js";
import type { SelectedFileRegistry } from "../files/selected-file-registry.js";
import type { ExperienceMaterialSource } from "./material-ingestion-types.js";
import { userDesignatedPageAsMaterial } from "./user-designated-page.js";

/** The user did not hand the open page over, so its text needs the normal approval. */
export class MaterialPageNotDesignatedError extends Error {
  public constructor() {
    super("用户本轮消息没有明确要求把当前网页写入经历，不能自动沉淀；请整理后用 prepare_experience_maintenance 提交，由用户在确认卡中决定");
    this.name = "MaterialPageNotDesignatedError";
  }
}

/** Reads the text of a material once, from the file, the open page or the message of the user. */
export class MaterialSourceReader {
  public constructor(
    private readonly files: SelectedFileRegistry,
    private readonly browser?: BrowserPageReader,
    private readonly currentUserText?: () => string | undefined,
  ) {}

  public async read(source: ExperienceMaterialSource) {
    if (source.kind === "file") {
      const selected = await this.files.read(source.fileId);
      const document = await (await this.files.reading(source.fileId)).document();
      return selectedMaterial({
        rawHash: createHash("sha256").update(selected.content).digest("hex"),
        sourceLabel: `${document.filename}${document.recognizedPages.length ? "（本机识别，请核对）" : ""}`, fullText: document.text,
        fullChunks: document.chunks, selectedTexts: source.selectedTexts,
      });
    }
    if (source.kind === "text") {
      const text = this.currentUserText?.()?.trim();
      if (!text) throw new Error("当前用户消息没有可沉淀的文本");
      if (!source.selectedTexts.length) {
        throw new Error("直接聊天文本必须选择经宿主验证的经历原文片段");
      }
      assertMaterialLength(text);
      return selectedMaterial({
        rawHash: hashText(text), sourceLabel: "用户直接补充", fullText: text,
        fullChunks: chunkMaterialText("用户补充", text),
        selectedTexts: source.selectedTexts,
      });
    }
    if (!this.browser) throw new Error("浏览器页面读取服务不可用");
    const page = await this.browser.readActivePage();
    if (!/^https?:\/\//u.test(page.url)) throw new Error("当前网页 URL 无效");
    if (!userDesignatedPageAsMaterial(this.currentUserText?.(), page.url)) {
      throw new MaterialPageNotDesignatedError();
    }
    if (page.textTruncated) throw new Error("当前网页正文被截断，不能冒充完整材料沉淀");
    assertMaterialLength(page.text);
    return selectedMaterial({
      rawHash: hashText(`${page.url}\0${page.text}`),
      sourceLabel: page.title || page.url, fullText: page.text,
      fullChunks: chunkMaterialText("网页正文", page.text),
      selectedTexts: source.selectedTexts,
    });
  }
}

function selectedMaterial(input: {
  rawHash: string;
  sourceLabel: string;
  fullText: string;
  fullChunks: ReturnType<typeof chunkMaterialText>;
  selectedTexts?: readonly string[] | undefined;
}) {
  const selections = [...new Set(
    (input.selectedTexts ?? []).map((text) => text.trim()).filter(Boolean),
  )];
  if (!selections.length) {
    return { sourceHash: input.rawHash, sourceLabel: input.sourceLabel,
      chunks: input.fullChunks };
  }
  for (const selection of selections) {
    if (!input.fullText.includes(selection)) {
      throw new Error("所选经历片段不在固定的原始材料中，不能沉淀");
    }
  }
  const text = selections.join("\n\n");
  assertMaterialLength(text);
  return {
    sourceHash: hashText(`${input.rawHash}\0${text}`),
    sourceLabel: input.sourceLabel,
    chunks: selections.flatMap((selection, index) =>
      chunkMaterialText(`所选原文片段 ${index + 1}`, selection)),
  };
}

function hashText(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

function assertMaterialLength(text: string): void {
  if (text.length > MAX_MATERIAL_CHARS) {
    throw new Error(`材料文本超过 ${MAX_MATERIAL_CHARS.toLocaleString()} 字符，请拆分后提交`);
  }
}
