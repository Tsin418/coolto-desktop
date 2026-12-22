import { ASK } from "../packaged-mock-answers.mjs";
import { WAITING_JOB } from "../packaged-fixtures.mjs";
import { approve, ask, CARD } from "./common.mjs";

const card = `document.querySelector('[data-testid=approval-card]')?.innerText.includes(${JSON.stringify(WAITING_JOB.title)})`;
const saved = `window.coolto.jobAssets.get().then((assets) =>
  assets.jds.some((job) => job.company === ${JSON.stringify(WAITING_JOB.company)}))`;

/** A card nobody has answered is still there after the page was loaded anew, and nothing is saved. */
export async function cardAfterReload(run) {
  const { app } = run;
  await app.click("[data-testid=sidebar-new-chat]");
  await ask(run, ASK.waiting, CARD);
  await app.until("the end of the answer", "!document.querySelector('[data-testid=chat-composer-stop]')", 30_000);
  await app.reload();
  await app.until("the card after the reload", card, 30_000);
  if (await app.js(saved)) throw new Error("The job was saved although nobody accepted it");
}

export async function cardAfterRestart(run) {
  const { app } = run;
  await app.until("the card after the restart", card, 30_000);
  if (await app.js(saved)) throw new Error("The job was saved although nobody accepted it");
  await approve(run);
  await app.until("the job of the accepted card", saved);
}
