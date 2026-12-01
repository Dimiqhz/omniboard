/** A subscribable value in the shape expected by `useSyncExternalStore`. */
export interface ReadableValue<Value> {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => Value;
}

export interface ObservableValue<Value> extends ReadableValue<Value> {
  set: (value: Value) => void;
}

export function createObservableValue<Value>(initial: Value): ObservableValue<Value> {
  let current = initial;
  const listeners = new Set<() => void>();
  return {
    getSnapshot: () => current,
    set(value) {
      current = value;
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
