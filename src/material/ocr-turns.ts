import type { MaterialOcrRequest, MaterialOcrWorkerPort } from "./material-ocr-service.js";

/**
 * The worker loads the language data for every document it is given, so two at once would need
 * twice the memory. Whoever asks waits for a turn; the waiting does not count as working time.
 */
export function oneOcrAtATime(worker: MaterialOcrWorkerPort): MaterialOcrWorkerPort {
  let last: Promise<unknown> = Promise.resolve();
  return {
    process(request: MaterialOcrRequest) {
      const time = Date.parse(request.deadlineAt) - Date.now();
      const turn = last.then(() => worker.process({
        ...request, deadlineAt: new Date(Date.now() + time).toISOString(),
      }));
      last = turn.catch(() => undefined);
      return turn;
    },
    cancel: (jobId) => worker.cancel(jobId),
    close: () => worker.close(),
  };
}
