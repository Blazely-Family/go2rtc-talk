/**
 * load-ha-elements: makes sure Home Assistant's tile icon element is defined before the tile is
 * drawn. HA loads it lazily with the tile card, so we ask HA's card helpers to create a tile card
 * once, then wait for the element (giving up after 10 s so the card never hangs).
 * In:  nothing
 * Out: Promise that resolves when ha-tile-icon exists, or after the time-out
 */
let loading = null;

export function loadHaElements() {
  if (customElements.get("ha-tile-icon")) return Promise.resolve();
  if (!loading) {
    const ready = customElements.whenDefined("ha-tile-icon");
    const giveUp = new Promise((resolve) => setTimeout(resolve, 10000));
    const ask = (async () => {
      const helpers = await window.loadCardHelpers?.();
      try { helpers?.createCardElement({ type: "tile", entity: "sun.sun" }); } catch { /* only loading code */ }
    })();
    loading = ask.then(() => Promise.race([ready, giveUp]));
  }
  return loading;
}
