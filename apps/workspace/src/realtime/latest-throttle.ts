export interface LatestThrottle<Value> {
  submit: (value: Value) => void;
  cancel: () => void;
}

/**
 * Throttle that emits the first value immediately, then at most one per `intervalMs`. Values within
 * a window replace each other and the latest is emitted when it ends.
 */
export function createLatestThrottle<Value>(
  send: (value: Value) => void,
  intervalMs: number,
): LatestThrottle<Value> {
  let lastSentAtMs = Number.NEGATIVE_INFINITY;
  let pending: { readonly value: Value } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const deliver = (value: Value) => {
    lastSentAtMs = Date.now();
    send(value);
  };

  return {
    submit(value) {
      const waitMs = lastSentAtMs + intervalMs - Date.now();
      if (timer === undefined && waitMs <= 0) {
        deliver(value);
        return;
      }
      pending = { value };
      timer ??= setTimeout(() => {
        timer = undefined;
        const latest = pending;
        pending = undefined;
        if (latest !== undefined) deliver(latest.value);
      }, waitMs);
    },
    cancel() {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      pending = undefined;
    },
  };
}
