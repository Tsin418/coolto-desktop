import { OCR_CANCELLED_MESSAGE } from "./material-ocr-contract.js";
import type { MaterialOcrRequest, MaterialOcrResult, MaterialOcrWorkerPort } from "./material-ocr-service.js";

/**
 * The worker loads the language data for every document it is given, so two at once would need
 * twice the memory. Whoever asks waits for a turn; the waiting does not count as working time.
 */
export function oneOcrAtATime(worker: MaterialOcrWorkerPort): MaterialOcrWorkerPort {
  let last: Promise<unknown> = Promise.resolve();
  /** Jobs that wait for their turn: cancelling one must not leave it to start later. */
  const waiting = new Map<string, (error: Error) => void>();
  return {
    process(request: MaterialOcrRequest) {
      const time = Date.parse(request.deadlineAt) - Date.now();
      return new Promise<MaterialOcrResult>((resolve, reject) => {
        waiting.set(request.jobId, reject);
        last = last.then(() => {
          if (!waiting.delete(request.jobId)) return undefined;
          return worker.process({ ...request, deadlineAt: new Date(Date.now() + time).toISOString() })
            .then(resolve, reject);
        }).catch(reject);
      });
    },
    async cancel(jobId) {
      const reject = waiting.get(jobId);
      if (!reject) return worker.cancel(jobId);
      waiting.delete(jobId);
      reject(new Error(OCR_CANCELLED_MESSAGE));
    },
    close: () => worker.close(),
  };
}
