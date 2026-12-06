/**
 * Let one submission run at a time: while a task is in flight further calls
 * are dropped. `setBusy` follows the in-flight state and goes back to false
 * when the task settles, also when it throws.
 */
export function createSubmitGuard(setBusy: (busy: boolean) => void) {
  let running = false;

  return async (task: () => Promise<void>): Promise<void> => {
    if (running) return;

    running = true;
    setBusy(true);
    try {
      await task();
    } finally {
      running = false;
      setBusy(false);
    }
  };
}
