// node scripts/scale/idle.mjs <profile> [idle minutes]
// Memory and listeners while pages and chats are switched over and over, then CPU while nobody does anything.
import { launch } from "./launch.mjs";

const [profile, minutes = "5"] = process.argv.slice(2);
if (!profile) throw new Error("usage: node scripts/scale/idle.mjs <profile> [minutes]");
const session = await launch(profile);
const { app, cdp, mainJs, sleep } = session;
const metrics = async (label) => {
  await cdp.send("HeapProfiler.collectGarbage", {}, 60_000);
  const all = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
  const processes = await mainJs("process.mainModule.require('electron').app.getAppMetrics().map((p) => ({ type: p.type, mb: Math.round(p.memory.workingSetSize / 1024) }))");
  const main = await mainJs("Math.round(process.memoryUsage().heapUsed / 1048576)");
  console.log(JSON.stringify({ label, pageHeapMb: Math.round(all.JSHeapUsedSize / 1048576), mainHeapMb: main,
    listeners: all.JSEventListeners, nodes: all.Nodes, processes }));
};
const click = (selector, text = "") => app.js(`[...document.querySelectorAll(${JSON.stringify(selector)})]
  .find((e) => e.getClientRects().length && e.innerText.trim().startsWith(${JSON.stringify(text)}))?.click()`);
try {
  await app.until("usable", "Boolean(document.querySelector('[data-nav=today]') && document.querySelector('textarea'))", 60_000);
  await cdp.send("Performance.enable");
  await sleep(8000);
  await metrics("started");
  for (let round = 1; round <= 3; round += 1) {
    for (let turn = 0; turn < 8; turn += 1) {
      for (const view of ["today", "tracker", "materials", "find_jobs"]) { await click(`[data-nav=${view}]`); await sleep(450); }
      await click(".main-workspace button", "我的岗位"); await sleep(450);
      await click(".conversation-row", `长对话${1 + (turn % 5)} `); await sleep(600);
      await click(".conversation-row", `对话${20 + turn} `); await sleep(400);
    }
    await metrics(`after ${round * 8} rounds of pages and chats`);
  }
  await click("[data-nav=today]");
  await sleep(10_000);
  const cpu = () => mainJs(`(() => ({ main: process.cpuUsage().user + process.cpuUsage().system,
    all: process.mainModule.require('electron').app.getAppMetrics().map((p) => ({ type: p.type, s: p.cpu.cumulativeCPUUsage ?? 0 })) }))()`);
  const before = await cpu();
  await sleep(Number(minutes) * 60_000);
  const after = await cpu();
  const seconds = Object.fromEntries(after.all.map((p, i) => [`${p.type}#${i}`, Math.round((p.s - (before.all[i]?.s ?? 0)) * 100) / 100]));
  console.log(JSON.stringify({ label: `idle ${minutes} min, CPU seconds`, mainMs: Math.round((after.main - before.main) / 1000), seconds }));
  await metrics("after idling");
} finally {
  await session.close();
}
