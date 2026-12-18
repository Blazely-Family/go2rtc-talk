/**
 * pick-color: turns a card colour setting into a CSS colour.
 * Home Assistant's named colours ("blue", "deep-orange"…) become their theme variables, so they
 * follow the theme like a tile card's colours do; anything else is used as given.
 * In:  setting (string | null), fallback CSS colour
 * Out: CSS colour string
 */
const NAMED = /^[a-z]+(-[a-z]+)*$/;

export function pickColor(setting, fallback) {
  if (!setting) return fallback;
  if (NAMED.test(setting) && !["none", "inherit", "transparent", "currentcolor"].includes(setting)) {
    return `var(--${setting}-color)`;
  }
  return setting;
}

export const IDLE_FALLBACK = "var(--primary-color)";
export const ACTIVE_COLOR = "var(--state-active-color, var(--amber-color))";
export const DISABLED_COLOR = "var(--disabled-color)";
