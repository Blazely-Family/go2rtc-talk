/**
 * fire-action: runs a normal Home Assistant action config (perform-action, navigate, more-info…)
 * by handing it to Home Assistant's own action handler, the same way built-in cards do. So the
 * phrase card's follow-up action supports everything HA's action picker offers, confirmations too.
 * In:  element (the card), action config (e.g. { action: "perform-action", perform_action: … })
 * Out: nothing
 */
export function fireAction(element, actionConfig) {
  if (!actionConfig) return;
  element.dispatchEvent(new CustomEvent("hass-action", {
    bubbles: true,
    composed: true,
    detail: { config: { tap_action: actionConfig }, action: "tap" },
  }));
}
