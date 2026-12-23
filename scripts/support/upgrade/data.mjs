import { MOCK_KEY } from "../packaged-mock-model.mjs";
import { ASK, REPLY } from "../packaged-mock-answers.mjs";
import { EDUCATION_LINE, WORK_LINES } from "../packaged-fixtures.mjs";
import { stored } from "../packaged-checks/backup.mjs";
import { ask, says } from "../packaged-checks/common.mjs";
import { importFile } from "../packaged-checks/imports.mjs";
import { jobByHand } from "../packaged-checks/jobs.mjs";
import { saveProvider, skipTour } from "../packaged-checks/start.mjs";

/** Runs in the page: what the user has, down to the texts, without times that a look may change. */
const contents = `(async () => {
  const api = window.coolto;
  const plain = (value) => JSON.stringify(value, (key, item) => /(?:At|Time)$/u.test(key) ? undefined : item);
  return {
    counts: await ${stored},
    language: document.documentElement.lang,
    provider: plain(await api.aiProvider.get()),
    profile: plain(await api.profile.get()),
    jobs: plain((await api.jobAssets.get()).jds),
    experiences: plain((await api.experiences.search()).items),
    materials: plain(await api.material.list()),
  };
})()`;

/** A first evening with Coolto: a language, a model with its key, a chat, an old resume, a job. */
export async function createData(run, files) {
  await run.app.until("the first page", "document.body.innerText.length > 40", 60_000);
  await run.app.useChinese();
  await skipTour(run);
  await saveProvider(run);
  await ask(run, ASK.hello, says(REPLY.hello));
  await importFile(run, "pdf", files.pdf, [...WORK_LINES, EDUCATION_LINE]);
  await jobByHand(run);
  run.before = await run.app.js(contents);
  const { counts } = run.before;
  for (const kind of ["experiences", "jobs", "conversations"]) if (!counts[kind]) throw new Error(`The check could not create ${kind}`);
  return describe(counts);
}

/** The same data as before, a version that knows itself, and a key that can still be read. */
export async function sameData(run, version) {
  const { app, model } = run;
  await app.until("the start page", "Boolean(document.querySelector('[data-testid=chat-composer-input]'))", 60_000);
  if (await app.js("Boolean(document.querySelector('.onboarding-workspace'))")) throw new Error("The tour came back: the app found no data");
  const shown = await app.js("window.coolto.updates.getState().then((state) => state.currentVersion)");
  if (shown !== version) throw new Error(`The app says it is version ${shown} instead of ${version}`);
  const now = await app.js(contents);
  const changed = Object.keys(now).filter((kind) => JSON.stringify(now[kind]) !== JSON.stringify(run.before[kind]));
  if (changed.length) {
    throw new Error(`Not the same as before: ${changed.map((kind) =>
      `${kind}\n  before ${JSON.stringify(run.before[kind]).slice(0, 600)}\n  now    ${JSON.stringify(now[kind]).slice(0, 600)}`).join("\n")}`);
  }
  // Earlier answers with the same words are still on the page: wait for one more of them, or the
  // check looks at the model before the app has reached it.
  const answers = `document.body.innerText.split(${JSON.stringify(REPLY.again)}).length`;
  const before = await app.js(answers);
  model.seen.keys.clear();
  await ask(run, ASK.again, `${answers} > ${before}`);
  if (!model.seen.keys.has(MOCK_KEY)) throw new Error("The saved API key was not used");
  run.before = await app.js(contents);
  return describe(now.counts);
}

function describe(counts) {
  return Object.entries(counts).filter(([, count]) => count).map(([kind, count]) => `${count} ${kind}`).join(", ");
}
