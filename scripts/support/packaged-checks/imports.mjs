import { ASK } from "../packaged-mock-answers.mjs";
import { DOCX_MARK, OCR_WORDS, PDF_MARK, PERSON } from "../packaged-fixtures.mjs";
import { approve, ask, CARD, freeComposer, openPage, plain } from "./common.mjs";

/** An old resume dropped into the chat becomes experiences after one confirmation. */
export async function importFile(run, kind, path, lines) {
  const { app, model } = run;
  // The words of an answer are there before it ends, and a file cannot be added until then.
  await freeComposer(run);
  await app.dropFile("[data-testid=chat-composer-surface]", path);
  if (kind === "pdf") {
    // The first resume is sorted out at once: nothing is typed or sent.
    await app.until("the card for the dropped resume", CARD, 60_000);
  } else {
    await app.until("the attachment", "Boolean(document.querySelector('[data-testid=chat-composer-attachment]'))");
    await ask(run, ASK[kind], CARD);
  }
  const lost = lines.filter((line) => !plain(model.seen.parsed[kind] ?? "").includes(plain(line)));
  if (lost.length) {
    throw new Error(`${lost.length} of ${lines.length} sentences were not read from ${path}.\nRead: ${model.seen.parsed[kind]?.slice(0, 1500)}`);
  }
  await run.shot(`${kind}-approval`);
  await approve(run);
  const mark = kind === "pdf" ? PDF_MARK : DOCX_MARK;
  await app.until(`the experience ${mark}`,
    `window.coolto.experiences.search().then((found) => JSON.stringify(found).includes(${JSON.stringify(mark)}))`);
  await app.until(`the name ${PERSON} in the sidebar`,
    `document.querySelector('.sidebar .user-name')?.innerText.trim() === ${JSON.stringify(PERSON)}`);
  return `${lines.length} sentences, name in the sidebar`;
}

export async function recognizeImage(run, path) {
  const { app } = run;
  await openPage(run, "materials", "附件与材料");
  await app.dropFile(".material-library-view", path);
  await app.until("the picture in the library", "window.coolto.material.list().then((items) => items.length === 1)");
  // Recognition starts by itself after the import.
  const text = await app.until("recognized text",
    `window.coolto.material.list().then(([item]) => window.coolto.material.get(item.materialId)).then((item) => {
      if (item.status === "failed") throw new Error("OCR failed: " + item.lastError);
      return item.previewText;
    })`, 120_000);
  const missing = OCR_WORDS.filter((word) => !plain(text).includes(word));
  if (missing.length) throw new Error(`Not recognized: ${missing.join(", ")}. Read: ${text}`);
  await app.until("the recognized text on the page",
    `document.body.innerText.replace(/\\s+/gu, "").includes(${JSON.stringify(plain(text))})`);
  return text.replace(/\s+/gu, " ").trim();
}
