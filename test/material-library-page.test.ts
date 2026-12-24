import assert from "node:assert/strict";
import test from "node:test";
import { pathToFileURL } from "node:url";

import type {
  MaterialApi,
  MaterialImportView,
  MaterialView,
} from "../src/desktop/shared/types/material.js";
import { planMaterialRelationProposal } from "../src/material/material-relations.js";
import { mountSfc, registerSfc, settle, type FakeNode } from "./support/tracker-sfc.js";

registerSfc([
  "MaterialLibraryView", "MaterialLibraryList", "MaterialDetailPanel", "MaterialOcrReview",
  "MaterialRelationComposer", "MaterialRelationProposal", "MaterialExperiencePicker", "MaterialImpactPreview",
]);
(globalThis as any).window ??= { coolto: {} };
const { default: MaterialLibraryView } = await import(pathToFileURL(
  `${process.cwd()}/src/desktop/renderer/src/material/MaterialLibraryView.vue`,
).href);

const wrapped = (channel: string, text: string) =>
  new Error(`Error invoking remote method '${channel}': Error: ${text}`);

function material(id: string, over: Partial<MaterialView> = {}): MaterialView {
  return {
    materialId: id, title: `材料 ${id}`, mediaKind: "pdf", sourceKind: "user_upload", sourceLabel: null,
    originalFilename: `${id}.pdf`, capturedAt: "2026-01-01T00:00:00.000Z", contentHash: "a".repeat(64),
    contentVersion: 1, classification: "unclassified", status: "unclassified", processingStatus: "completed",
    previewText: null, previewTruncated: false, ocrConfidence: null, needsUserConfirmation: false,
    expiresAt: null, relationCount: 0, citationCount: 0, relatedExperienceIds: [], lastError: null, ...over,
  };
}

function experience(id: string, title: string, startDate: string, endDate: string | null, status = "active") {
  return {
    id, title, startDate, endDate, status, category: "work", organization: "云杉科技", role: null, location: null,
    tags: [], resumeSectionKey: null, resumeSectionLabel: null, currentRevision: null,
    createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

const EXPERIENCES = [
  experience("exp-old", "数据分析实习", "2021-06", "2021-09"),
  experience("exp-new", "后端工程师", "2022-07", "present"),
  experience("exp-archived", "校园活动", "2019-03", "2019-05", "archived"),
];

async function page(materials: MaterialView[], over: Partial<MaterialApi> = {}) {
  const api = {
    list: async () => materials.map((item) => ({ ...item, previewText: null })),
    // Every answer of the host is a new object.
    get: async (id: string) => structuredClone(materials.find((item) => item.materialId === id)),
    ...over,
  } as unknown as MaterialApi;
  const experienceApi = {
    search: async (options: { status?: string }) => ({
      items: EXPERIENCES.filter((item) => item.status === options.status), nextCursor: null,
    }),
  };
  const mounted = mountSfc(MaterialLibraryView, { api, experienceApi });
  await settle();
  return mounted;
}

const button = (root: FakeNode, label: string): FakeNode => {
  const found = root.byTag("button").find((node) => node.text.trim() === label
    || node.props["aria-label"] === label);
  assert.ok(found, `no button “${label}”: ${root.text}`);
  return found;
};
async function click(root: FakeNode, label: string): Promise<void> {
  button(root, label).props.onClick();
  await settle();
}

test("a material is linked by choosing experiences by title and dates, never by an ID", async () => {
  const item = material("mat-1", { relatedExperienceIds: ["exp-archived"] });
  const calls: Array<[string, any]> = [];
  const { root, unmount } = await page([item], {
    prepareRelation: async (input) => {
      calls.push(["prepare", input]);
      return { proposalId: "p-1", materialId: "mat-1", classification: "classified", status: "pending", experienceIds: ["exp-new"] };
    },
    approveRelation: async (proposalId) => {
      calls.push(["approve", proposalId]);
      item.relatedExperienceIds = ["exp-archived", "exp-new"];
      return { proposalId, materialId: "mat-1", classification: "classified", status: "approved", experienceIds: ["exp-new"] };
    },
  });
  assert.match(root.byClass("material-related-experiences")[0]!.text, /校园活动\s*2019\.03 – 2019\.05/u);
  const options = root.byClass("material-experience-option");
  assert.deepEqual(options.map((node) => node.text.replace(/\s+/gu, "")), [
    "后端工程师云杉科技2022.07–至今", "数据分析实习云杉科技2021.06–2021.09",
  ]);
  assert.equal(root.byTag("textarea").length, 0);

  options[0]!.byTag("input")[0]!.props.onChange();
  await settle();
  await click(root, "关联所选的 1 条经历");
  assert.deepEqual(calls[0], ["prepare", {
    materialId: "mat-1", classification: "classified",
    experienceReferences: [{ experienceId: "exp-new", citations: [{ kind: "section", sectionLabel: "全文" }] }],
  }]);
  assert.match(root.byClass("material-relation-proposal")[0]!.text, /后端工程师/u);
  await click(root, "确认关联");
  assert.deepEqual(calls[1], ["approve", "p-1"]);
  assert.match(root.byClass("material-related-experiences")[0]!.text, /后端工程师/u);
  assert.equal(root.byClass("material-experience-option").length, 1, "a linked experience is not offered again");
  assert.doesNotMatch(root.text, /exp-|Experience/u);
  unmount();
});

// The host refuses one citation for two experiences.
test("several experiences can be linked at once", async () => {
  const asset = {
    schema: "material.asset", version: 1,
    identity: { materialId: "mat_1", ownerId: "owner-1", contentHash: "a".repeat(64), contentVersion: 1 },
    metadata: { title: "材料", mediaKind: "pdf", sourceKind: "user_upload", sourceLabel: null, originalFilename: "a.pdf", capturedAt: "2026-01-01T00:00:00.000Z" },
    processing: { status: "completed", ocr: null },
  } as const;
  const { root, unmount } = await page([material("mat_1")], {
    prepareRelation: async (input) => {
      const proposal = planMaterialRelationProposal({
        proposalId: "p-1", preparedAt: "2026-01-02T00:00:00.000Z", material: asset, classification: input.classification,
        experienceReferences: input.experienceReferences.map((reference) => ({
          experienceId: reference.experienceId,
          citations: reference.citations.map((location) => ({
            schema: "material.citation", version: 1, ownerId: "owner-1", materialId: "mat_1",
            materialHash: "a".repeat(64), materialVersion: 1, location,
          })),
        })),
      });
      return {
        proposalId: proposal.proposalId, materialId: "mat_1", classification: "classified", status: "pending",
        experienceIds: proposal.experienceReferences.map((reference) => reference.experienceId),
      };
    },
  });
  for (const option of root.byClass("material-experience-option")) {
    option.byTag("input")[0]!.props.onChange();
    await settle();
  }
  await click(root, "关联所选的 2 条经历");
  assert.equal(root.byClass("material-error-banner").length, 0, root.byClass("material-error-banner")[0]?.text);
  assert.equal(root.byClass("material-relation-proposal")[0]?.byTag("li").length, 2);
  unmount();
});

test("one file that cannot be read does not stop the others, and a repeated one is reported", async () => {
  const list: MaterialView[] = [];
  const { root, unmount } = await page(list, {
    select: async () => ["加密.pdf", "笔记.md", "旧.txt"].map((filename) =>
      ({ id: filename, filename, type: "pdf" as const, sizeBytes: 1 })),
    import: async ({ fileId }) => {
      if (fileId === "加密.pdf") throw wrapped("material:import", "材料文本超过 180,000 字符，请拆分后上传");
      const view = material(fileId, { title: fileId });
      list.push(view);
      return { ...view, duplicate: fileId === "旧.txt" } as MaterialImportView;
    },
  });
  await click(root, "导入材料");
  assert.equal(root.byClass("material-error-banner")[0]?.byTag("span")[0]?.text,
    "“加密.pdf”：材料文本超过 180,000 字符，请拆分后上传");
  assert.equal(root.byClass("material-notice")[0]?.text, "“旧.txt”已在「附件与材料」中，没有重复添加");
  assert.equal(root.byClass("material-row").length, 2);
  unmount();
});

test("the text of the selected material is shown, and its type in words", async () => {
  const { root, unmount } = await page([material("mat-1", { text: "负责支付网关重构。", mediaKind: "docx" })]);
  assert.match(root.byClass("material-preview-section")[0]!.text, /负责支付网关重构/u);
  assert.match(root.byClass("material-meta-grid")[0]!.text, /Word 文档/u);
  unmount();
});

test("the page follows recognition until the text is there", async () => {
  const item = material("mat-1", { mediaKind: "png", status: "processing", processingStatus: "processing" });
  let reads = 0;
  const { root, unmount } = await page([item], {
    list: async () => { reads += 1; return [structuredClone(item)]; },
  });
  assert.match(root.byClass("material-preview-section")[0]!.text, /正在识别文字/u);
  item.status = "unclassified";
  item.text = "识别出的文字";
  await new Promise((resolve) => setTimeout(resolve, 1_700));
  await settle();
  assert.match(root.byClass("material-preview-section")[0]!.text, /识别出的文字/u);
  const done = reads;
  await new Promise((resolve) => setTimeout(resolve, 1_700));
  assert.equal(reads, done, "nothing is read any more once nothing is waiting");
  unmount();
});

test("uncertain text is corrected in place, and unchanged text is confirmed as it is", async () => {
  const confirmed: Array<string | undefined> = [];
  const item = material("mat-1", {
    mediaKind: "png", status: "needs_confirmation", needsUserConfirmation: true, ocrConfidence: 0.42,
    previewText: "支付网天", text: "支付网天重构",
  });
  const { root, unmount } = await page([item], {
    confirmOcr: async (_id, text) => { confirmed.push(text); return item; },
  });
  const field = root.byTag("textarea")[0]!;
  assert.equal(field.value, "支付网天重构");
  await click(root, "确认 OCR 结果");
  field.type("支付网关重构");
  await settle();
  await click(root, "确认 OCR 结果");
  assert.deepEqual(confirmed, [undefined, "支付网关重构"]);
  unmount();
});

test("deleting names the material and the experiences it is linked to; errors are plain", async () => {
  const { root, unmount } = await page([material("mat-1")], {
    previewDelete: async () => ({
      materialId: "mat-1", confirmationToken: "t-1", publishedAssetsPreserved: true,
      affectedExperiences: [
        { experienceId: "exp-new", citationCount: 1 }, { experienceId: "exp-new", citationCount: 2 },
        { experienceId: "exp-gone", citationCount: 1 },
      ],
    }),
    confirmDelete: async () => { throw wrapped("material:delete:confirm", "材料删除确认已取消或已使用"); },
  });
  await click(root, "删除材料");
  const dialog = root.byClass("material-impact-preview")[0]!;
  assert.match(dialog.text, /材料 mat-1/u);
  assert.deepEqual(dialog.byTag("li").map((node) => node.text), ["后端工程师", "已删除的经历"]);
  await click(root, "确认删除");
  assert.equal(root.byClass("material-error-banner")[0]?.byTag("span")[0]?.text, "材料删除确认已取消或已使用");
  assert.equal(root.byClass("material-impact-preview").length, 0);
  unmount();
});

test("a damaged material says so instead of looking empty, and can still be deleted", async () => {
  const text = "这份材料的文件已损坏，读不出来。重新导入原来的文件就能恢复它。";
  const items = [material("mat-1", { status: "ready" })];
  const { root, unmount } = await page(items, {
    get: async () => { throw wrapped("material:get", text); },
    previewDelete: async () => ({
      materialId: "mat-1", confirmationToken: "t-1", publishedAssetsPreserved: true, affectedExperiences: [],
    }),
    confirmDelete: async () => { items.length = 0; },
  });
  assert.equal(root.byClass("material-detail-error")[0]?.text, text);
  assert.doesNotMatch(root.text, /没有可显示的文字|关联所选/u);
  await click(root, "删除材料");
  await click(root, "确认删除");
  assert.match(root.text, /还没有材料/u);
  unmount();
});

test("a library that could not be read is never shown as empty, and can be tried again", async () => {
  let broken = true;
  const { root, unmount } = await page([material("mat-1")], {
    list: async () => {
      if (broken) throw wrapped("material:list", "材料本地锁繁忙，请稍后重试");
      return [material("mat-1")];
    },
  });
  assert.match(root.text, /材料本地锁繁忙/u);
  assert.doesNotMatch(root.text, /还没有材料/u);
  await click(root, "关闭");
  assert.doesNotMatch(root.text, /还没有材料/u);
  broken = false;
  await click(root, "重试");
  assert.match(root.text, /材料 mat-1/u);
  unmount();
});
