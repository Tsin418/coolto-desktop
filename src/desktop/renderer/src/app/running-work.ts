import { translateFormat } from "../i18n/locale.js";

interface Work {
  /** What it is and how far it has come, or nothing when it is done. */
  name(): string | undefined;
  /** Ends it after the step it is at. */
  stop(): Promise<unknown>;
}
const running = new Set<Work>();

/** For work this page does step by step, such as saving a table: it would break off when the page goes away. */
export function askAboutRunningWork(work: Work): void { running.add(work); }

export function runningWork(): string | undefined {
  for (const work of running) {
    const name = work.name();
    if (name) return name;
  }
  return undefined;
}

export async function stopRunningWork(): Promise<void> {
  await Promise.all([...running].filter((work) => work.name()).map((work) => work.stop()));
}

/** Why the data behind the page cannot be replaced or deleted yet. */
export function waitForWork(): string | undefined {
  const work = runningWork();
  return work && translateFormat("{work}还没有做完，请等它完成或停下后再试。", { work });
}
