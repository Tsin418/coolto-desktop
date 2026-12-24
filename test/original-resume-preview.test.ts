import assert from "node:assert/strict";
import test from "node:test";
import { deflateSync } from "node:zlib";

import { createCanvas, loadImage } from "@napi-rs/canvas";

import type { DeliveryResumeFile } from "../src/delivery-resume-files/types.js";
import { originalResumePreview } from "../src/desktop/main/delivery-resume-files/original-resume-preview.js";
import { pdfFirstPage } from "../src/files/pdf-first-page.js";
import { pdfOf, RESUME_LINES, textPage } from "./support/small-pdf.js";

const ID = "00000000-0000-4000-8000-000000000001";

test("the first page of a PDF is drawn on this computer", async () => {
  const { png, pageCount } = await pdfFirstPage("resume.pdf", pdfOf([textPage(RESUME_LINES), textPage(["second"])]));
  assert.equal(pageCount, 2);
  const image = await loadImage(Buffer.from(png));
  assert.equal(image.width, 1_100);
  const context = createCanvas(image.width, image.height).getContext("2d");
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, image.width, Math.floor(image.height / 4));
  assert.ok(data.some((value, index) => index % 4 === 0 && value < 100), "the text of the page is on it");
});

test("a file that cannot be drawn says why, without its path", async () => {
  await assert.rejects(pdfFirstPage("resume.pdf", Buffer.from("%PDF-1.7\nnot a pdf")), /“resume\.pdf”不是有效的 PDF/u);
});

test("the window gets a picture of a PDF, nothing for a Word file, and never a path", async () => {
  let type = "pdf";
  const repository = {
    get: async (id: string) => {
      if (id !== ID) throw new Error("无效的投递文件 ID");
      return { id, type, originalFilename: "resume.pdf" } as DeliveryResumeFile;
    },
    content: async () => pdfOf([textPage(RESUME_LINES)]),
  };
  const shown = await originalResumePreview(repository, { fileId: ID });
  assert.deepEqual(Object.keys(shown!).sort(), ["dataUrl", "pageCount"]);
  assert.match(shown!.dataUrl, /^data:image\/png;base64,/u);
  type = "docx";
  assert.equal(await originalResumePreview(repository, { fileId: ID }), undefined);
  await assert.rejects(originalResumePreview(repository, { fileId: "../x" }), /无效的投递文件/u);
});

test("a file that unpacks to far more than a page holds is not drawn", async () => {
  const drawing = deflateSync(Buffer.alloc(40 * 1024 * 1024, " "));
  const pdf = Buffer.concat([
    Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Length ${drawing.length} /Filter /FlateDecode >>\nstream\n`), drawing,
    Buffer.from("\nendstream\nendobj\n"),
  ]);
  await assert.rejects(pdfFirstPage("resume.pdf", pdf), /“resume\.pdf”展开后的内容太多/u);
});
