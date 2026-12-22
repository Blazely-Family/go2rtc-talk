/**
 * render-tile: draws the one-row tile all the cards use: Home Assistant's own tile icon, a name and
 * a second line. Built once; update() only changes what differs, so nothing flickers.
 * The card's own ha-card is kept as-is so themes and card-mod still style it.
 * In:  create(shadowRoot, styles) ; update(parts, view, press)
 *      view = { icon, primary, secondary, color, active, disabled } (pick-*-view)
 *      press = "tap" | "hold" (hold disables scrolling on the tile so a held finger isn't stolen)
 * Out: parts = { card, tile, icon, primary, secondary } (tile is what presses are attached to)
 */
export function createTile(root, styles) {
  root.innerHTML = `
    <style>${styles}</style>
    <ha-card>
      <div class="tile" role="button" tabindex="0">
        <ha-tile-icon><ha-icon slot="icon"></ha-icon></ha-tile-icon>
        <div class="info"><span class="primary"></span><span class="secondary"></span></div>
      </div>
    </ha-card>`;
  return {
    card: root.querySelector("ha-card"),
    tile: root.querySelector(".tile"),
    icon: root.querySelector("ha-icon"),
    primary: root.querySelector(".primary"),
    secondary: root.querySelector(".secondary"),
  };
}

export function updateTile(parts, view, press) {
  const { tile, icon, primary, secondary } = parts;
  if (icon.icon !== view.icon) icon.icon = view.icon;
  if (primary.textContent !== view.primary) primary.textContent = view.primary;
  if (secondary.textContent !== view.secondary) secondary.textContent = view.secondary;
  tile.style.setProperty("--tile-color", view.color);
  tile.classList.toggle("active", !!view.active);
  tile.classList.toggle("disabled", !!view.disabled);
  tile.classList.toggle("hold", press === "hold");
  tile.setAttribute("aria-disabled", view.disabled ? "true" : "false");
  tile.setAttribute("aria-label", `${view.primary}: ${view.secondary}`);
}
