import { writeFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * Runs named checks one after the other and stops at the first that fails. Prints the name and
 * the reason first, as run-and-explain.mjs expects, then what the app showed. Resolves to whether all passed.
 */
export async function runChecks(run, shots, steps) {
  let current = "start";
  let count = 0;
  const slug = () => `${String(count).padStart(2, "0")}-${current.toLowerCase().replace(/[^a-z0-9]+/gu, "-")}`;
  run.shot = (name) => run.app.shot(join(shots, `${name}.png`));
  try {
    await steps(async (name, action) => {
      current = name;
      count += 1;
      const started = Date.now();
      const detail = await action();
      console.log(`ok  ${name} (${((Date.now() - started) / 1000).toFixed(1)}s)${detail ? ` - ${detail}` : ""}`);
    });
    console.log(`\nAll ${count} checks passed.`);
    return true;
  } catch (error) {
    const { app } = run;
    console.error(`\nFAILED: ${current}\n${error.stack ?? error}`);
    if (app?.running()) {
      console.error(`\n--- page ---\n${await app.text().catch(() => "(not reachable)")}`);
      await app.shot(join(shots, `failed-${slug()}.png`)).catch(() => undefined);
    }
    console.error(`\n--- output of the app ---\n${app?.output().slice(-6000) ?? "(not started)"}`);
    await writeFile(join(shots, "app-output.txt"), app?.output() ?? "");
    return false;
  } finally {
    run.app?.kill();
  }
}
