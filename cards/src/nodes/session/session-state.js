/**
 * session-state: the small state holder both sessions share. Holds the current state name and
 * details, tells the card on every change, and clears an error back to idle after a few seconds
 * so a failure shows briefly and then the button is usable again.
 * In:  onChange(snapshot) callback, errorShowMs
 * Out: { get(), set(state, details?), fail(reason), dispose() }
 *      snapshot = { state, reason?, startedAt? }
 */
export const ERROR_SHOW_MS = 4000;

export function createSessionState(onChange, errorShowMs = ERROR_SHOW_MS) {
  let snapshot = { state: "idle" };
  let errorTimer = null;

  function set(state, details = {}) {
    clearTimeout(errorTimer);
    snapshot = { state, ...details };
    onChange?.(snapshot);
  }

  return {
    get: () => snapshot,
    set,
    fail(reason) {
      set("error", { reason });
      errorTimer = setTimeout(() => set("idle"), errorShowMs);
    },
    dispose() { clearTimeout(errorTimer); },
  };
}
