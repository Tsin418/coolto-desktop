import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

import { ASK } from "../packaged-mock-answers.mjs";
import { DOCX_MARK, PDF_MARK, PERSON } from "../packaged-fixtures.mjs";
import { ask, plain, savedFile, says } from "./common.mjs";

const FONTS = ["Liberation Serif", "Noto Serif SC"];
const FACTS = ["820ms", "5 万 QPS"];
const SHORT_LINE = "负责订单中台的日常开发";
/** Its label goes on with the reasons while the resume is below the standard. */
const EXPORT = "[aria-label^='导出到本地文件']";

export async function generateResume(run) {
  const { app } = run;
  await ask(run, ASK.resume, "window.coolto.resumeDrafts.list().then((items) => items.length > 0)", 120_000);
  await app.until("the end of the generation", "!document.querySelector('[data-testid=chat-composer-stop]')", 120_000);
  const draft = await app.until("the stored resume", `window.coolto.resumeDrafts.list()
    .then(([item]) => window.coolto.resumeDrafts.get(item.artifactId))
    .then((item) => ({ pages: item.compileResult.pageCount, usage: item.compileResult.usageRatio,
      ready: item.generationReadiness.ready, text: JSON.stringify(item.structure) }))`, 60_000);
  if (draft.pages !== 1) throw new Error(`The résumé has ${draft.pages} pages`);
  if (FACTS.some((fact) => !draft.text.includes(fact))) throw new Error("The résumé lacks facts from the imported files");
  if (!draft.ready) throw new Error("The résumé does not reach the standard, though the model wrote it from good evidence");
  return `1 page, ${Math.round(draft.usage * 100)}% used, ready`;
}

export async function resumeFonts({ app }) {
  await app.until("the résumé page", "Boolean(document.querySelector('.artifact-panel [class*=resume]'))");
  const fonts = await app.js(`document.fonts.ready.then(() => [...document.fonts]
    .filter((font) => /Liberation Serif|Noto Serif SC/u.test(font.family))
    .map((font) => font.family.replaceAll('"', '') + ": " + font.status))`);
  for (const family of FONTS) {
    if (!fonts.some((font) => font === `${family}: loaded`)) throw new Error(`${family} is not loaded: ${fonts.join(", ")}`);
  }
  return fonts.join(", ");
}

export async function exportResume(run) {
  await run.app.click(EXPORT);
  const pdf = await readResumePdf(await savedFile(run, ".pdf"));
  await run.app.until("the note about the export", says("已导出到"));
  const missing = [PERSON, PDF_MARK, DOCX_MARK, ...FACTS].filter((text) => !pdf.text.includes(plain(text)));
  if (missing.length) throw new Error(`Missing in the PDF: ${missing.join(", ")}. It says: ${pdf.text.slice(0, 1500)}`);
  return `${pdf.name}: 1 page, ${pdf.fonts.join(", ")}`;
}

/** Keeps the resume that reaches the standard in the library, for the application. */
export async function saveResume({ app }) {
  await app.click("保存到简历库");
  await app.until("the resume in the library", "window.coolto.library.list().then((items) => items.length === 1)");
  await app.until("the note about the saved resume", says("已保存到简历库"));
}

/** Shortens one line by hand; the app then asks before it lets the resume out. */
export async function exportBelowStandard(run) {
  const { app } = run;
  await app.fill(".resume-document-bullet-text", SHORT_LINE);
  await app.press("Enter");
  await app.until("the shortfalls of the shortened resume", `window.coolto.resumeDrafts.list()
    .then(([item]) => window.coolto.resumeDrafts.get(item.artifactId))
    .then((item) => Boolean(item.deliveryManifest?.shortfalls?.length))`, 30_000);
  // The page hears of it a moment after the host, and its longer status line then moves the buttons.
  await app.until("the page to say that the resume is below the standard", says("未达标"));
  await app.click(EXPORT);
  await app.until("the question about the standard", "Boolean(document.querySelector('[data-testid=resume-below-standard-dialog]'))");
  await run.shot("below-standard-question");
  await app.click("仍要导出");
  const pdf = await readResumePdf(await savedFile(run, ".pdf"));
  if (!pdf.text.includes(plain(SHORT_LINE))) throw new Error("The PDF does not hold the line that was shortened");
}

/** One page, made with the bundled fonts, all of them inside the file. */
async function readResumePdf({ name, bytes }) {
  const pdf = await getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;
  if (pdf.numPages !== 1) throw new Error(`${name} has ${pdf.numPages} pages`);
  const content = await (await pdf.getPage(1)).getTextContent();
  const source = bytes.toString("latin1");
  const fonts = [...new Set([...source.matchAll(/\/FontName\s*\/(?:[A-Z]{6}\+)?([\w-]+)/gu)].map(([, font]) => font))];
  for (const family of FONTS) {
    if (!fonts.some((font) => font.startsWith(plain(family)))) throw new Error(`${name} lacks ${family}: ${fonts.join(", ") || "no fonts"}`);
  }
  const foreign = fonts.filter((font) => !FONTS.some((family) => font.startsWith(plain(family))));
  if (foreign.length) throw new Error(`${name} uses other fonts: ${foreign.join(", ")}`);
  await pdf.loadingTask.destroy();
  return { name, fonts, text: plain(content.items.map((item) => item.str).join("")) };
}
