import { ASK, FORM_VALUES, REPLY } from "../packaged-mock-answers.mjs";
import { approve, ask, CARD, says } from "./common.mjs";

/** The user opens a form in the built-in browser; the Agent fills it once that is allowed, and sends nothing. */
export async function fillForm(run) {
  const { app, site } = run;
  await app.click("[data-testid=sidebar-new-chat]");
  await app.click("浏览器");
  const shell = await app.page("the window of the built-in browser", (url) => url.includes("browser-shell"));
  await shell.fill(".address", site.url);
  await shell.press("Enter");
  const page = await app.page("the form in the built-in browser", (url) => url === site.url);
  await page.until("the loaded form", "document.readyState === 'complete' && Boolean(document.querySelector('form'))");
  const values = "Object.fromEntries([...document.querySelectorAll('label')].map((label) => [label.innerText.trim(), label.control.value]))";

  await ask(run, ASK.form, CARD);
  const early = await page.js(values);
  if (Object.values(early).some(Boolean)) throw new Error(`Filled before it was allowed: ${JSON.stringify(early)}`);
  await run.shot("form-permission");
  await approve(run);
  await app.until("the filled form", says(REPLY.form), 60_000);
  const filled = await page.js(values);
  const wrong = Object.keys(FORM_VALUES).filter((label) => filled[label] !== FORM_VALUES[label]);
  if (wrong.length) throw new Error(`Not filled as told: ${wrong.join(", ")}. The form holds ${JSON.stringify(filled)}`);
  if (site.seen.submitted) throw new Error("The form was sent without the user");
  await page.shot(run.shotPath("filled-form"));
  for (const open of [shell, page]) open.session.close();
  await app.click("浏览器");
  await app.until("the closed browser", "window.coolto.browser.getState().then((state) => !state.isOpen)");
  return `${Object.keys(FORM_VALUES).length} fields, not sent`;
}
