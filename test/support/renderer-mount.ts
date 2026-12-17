import { createRenderer, defineComponent } from "vue";

const noop = () => undefined;
const { createApp } = createRenderer<object, object>({
  createElement: () => ({}),
  createText: () => ({}),
  createComment: () => ({}),
  insert: noop,
  remove: noop,
  setText: noop,
  setElementText: noop,
  parentNode: () => null,
  nextSibling: () => null,
  patchProp: noop,
});

/** Runs a renderer composable inside a mounted no-op component so lifecycle hooks fire. */
export function mountComposable<T>(factory: () => T): { result: T; unmount(): void } {
  let result!: T;
  const app = createApp(defineComponent({
    setup() {
      result = factory();
      return () => null;
    },
  }));
  app.mount({});
  return { result, unmount: () => app.unmount() };
}

export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (cause: unknown) => void;
  const promise = new Promise<T>((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}

export const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
