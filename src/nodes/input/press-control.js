/**
 * press-control: turns presses on a tile into start / stop for the two ways of talking, and works
 * on touch screens, mice and keyboards.
 *   "tap":  each tap (click, Enter or Space) calls onToggle.
 *   "hold": finger/mouse down (or Space down) calls onStart; lifting, sliding off or the browser
 *           cancelling the touch calls onStop. Long-press menus and text selection are blocked
 *           so a held finger keeps the mic on.
 * In:  element, { mode: "tap" | "hold", onToggle(), onStart(), onStop() }
 * Out: detach() — removes every listener
 */
export function attachPress(element, { mode, onToggle, onStart, onStop }) {
  const listeners = [];
  const on = (type, fn, options) => {
    element.addEventListener(type, fn, options);
    listeners.push(() => element.removeEventListener(type, fn, options));
  };
  const isActivateKey = (e) => e.key === "Enter" || e.key === " ";

  on("contextmenu", (e) => e.preventDefault());

  if (mode === "hold") {
    let holding = false;
    const start = () => { if (!holding) { holding = true; onStart(); } };
    const stop = () => { if (holding) { holding = false; onStop(); } };
    on("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      element.setPointerCapture?.(e.pointerId);
      start();
    });
    on("pointerup", stop);
    on("pointercancel", stop);
    on("lostpointercapture", stop);
    on("keydown", (e) => { if (e.key === " " && !e.repeat) { e.preventDefault(); start(); } });
    on("keyup", (e) => { if (e.key === " ") { e.preventDefault(); stop(); } });
    on("blur", stop);
  } else {
    on("click", () => onToggle());
    on("keydown", (e) => { if (isActivateKey(e) && !e.repeat) { e.preventDefault(); onToggle(); } });
  }

  return () => listeners.forEach((off) => off());
}
