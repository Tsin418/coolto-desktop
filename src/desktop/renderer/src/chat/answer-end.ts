import { watch, type Ref } from "vue";

interface OpenChat {
  current: Readonly<Ref<{ id: string } | undefined>>;
  answering: Readonly<Ref<boolean>>;
  running: Readonly<Ref<boolean>>;
}

/**
 * The page shows the end of an answer a moment before it is saved and its file is taken off.
 * What the user sends or adds in that moment waits here; it used to be dropped without a word.
 */
export function createAnswerEnd({ current, answering, running }: OpenChat) {
  const endings = new Map<string, Promise<unknown>>();

  /** Returns at once while an answer is being written (nothing can be sent then) and for a chat that was left. */
  async function saved(): Promise<void> {
    const chat = current.value?.id;
    const free = () => !answering.value || running.value || current.value?.id !== chat;
    if (!free()) {
      let stop = (): void => undefined;
      await new Promise<void>((resolve) => { stop = watch(free, (now) => { if (now) resolve(); }, { flush: "sync" }); });
      stop();
    }
    if (chat && current.value?.id === chat && !running.value) await endings.get(chat);
  }

  /** `run` lasts until everything after its answer is done too. */
  function follow(chat: string, run: Promise<unknown>): void {
    const ending = Promise.allSettled([endings.get(chat), run]).then(() => {
      if (endings.get(chat) === ending) endings.delete(chat);
    });
    endings.set(chat, ending);
  }

  return { saved, follow };
}
