import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { startPackagedApp, freePort } from "../packaged-app.mjs";
import { createData, sameData } from "./data.mjs";
import { startFeed, updateFromTheMenu } from "./in-app-update.mjs";
import { countFiles } from "./windows.mjs";

/**
 * The life of an installation, the same on every system. `system` installs, checks and removes
 * the real thing (windows.mjs, mac.mjs); `versions` are the build under test and the same build
 * with a higher number. Without a `profile` the app uses the user's own data folder.
 */
export async function upgradeSteps(run, system, versions, check) {
  const start = async (env) => {
    run.starts = (run.starts ?? 0) + 1;
    run.app = await startPackagedApp({
      appPath: system.appPath(), profile: run.profile, netLog: join(run.work, `net-${run.starts}.json`), env,
    }).catch(async (error) => { throw new Error(`${await system.whyNoStart?.() ?? ""}${error.message}`); });
  };
  const quit = async () => {
    const detail = await run.app.quit();
    if (run.app.problems.length) throw new Error(`Errors in the page:\n${[...new Set(run.app.problems)].join("\n")}`);
    return detail;
  };
  const lookAndQuit = async (which) => {
    await start();
    const detail = await sameData(run, versions[which]);
    await quit();
    return detail;
  };

  await check("nothing is installed yet", () => system.refuse());
  await check(`install ${versions.old} in a folder of one's own choice`, () => system.install("old", "chosen"));
  if (system.allowBothVersions) {
    await check("the key in the keychain", () => system.allowBothVersions(async () => { await start(); await quit(); }));
  }
  await check("the first evening with the app", async () => {
    await start();
    const detail = await createData(run, run.files);
    await quit();
    return detail;
  });

  await check(`install ${versions.next} over it`, () => system.install("next"));
  await check("the new version has all data", () => lookAndQuit("next"));

  await check(`go back to ${versions.old}`, () => system.install("old"));
  if (system.canReplaceRunning) {
    await check("the old version has all data as well", async () => { await start(); return sameData(run, versions.old); });
    await check(`install ${versions.next} while the app is running`, async () => {
      const ended = run.app.ended(240_000);
      ended.catch(() => undefined);
      await system.install("next");
      const code = await ended;
      await run.app.gone();
      return `the installer closed the app (code ${code})`;
    });
    await check("the new version has all data after that", () => lookAndQuit("next"));
    await check(`go back to ${versions.old} again`, () => system.install("old"));
  }

  await check("update from inside the app", async () => {
    const feed = await startFeed(system.updateFolder, await freePort());
    try {
      await start({ COOLTO_UPDATE_FEED_URL: feed.url });
      await sameData(run, versions.old);
      await updateFromTheMenu(run, versions.next);
      await system.finishUpdate("next");
    } finally { feed.close(); }
  });
  await check("the updated app has all data", () => lookAndQuit("next"));

  await check("uninstall", async () => {
    const before = await countFiles(system.data);
    await system.uninstall();
    await sleep(1_000);
    const after = await countFiles(system.data);
    if (!before || after !== before) throw new Error(`${system.data} had ${before} files before the uninstall and ${after} after it`);
    return `the program is gone, the data is still in ${system.data}`;
  });
  await check("install again in the suggested folder", () => system.install("next", "suggested"));
  await check("the data is back", () => lookAndQuit("next"));
  if (system.downloaded) await check("the app as a download", () => system.downloaded());
}
