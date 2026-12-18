/**
 * styles: all CSS for both cards. The tile copies Home Assistant's tile card (same theme
 * variables for padding, fonts and colours) so it sits naturally next to tile and Mushroom cards.
 * In:  nothing
 * Out: STYLES (string)
 */
export const STYLES = `
  :host { display: block; height: 100%; }
  ha-card { height: 100%; overflow: hidden; }
  .tile {
    display: flex; align-items: center; gap: 10px;
    height: 100%; box-sizing: border-box; padding: 10px;
    cursor: pointer; outline: none;
    user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
    touch-action: manipulation; -webkit-tap-highlight-color: transparent;
  }
  .tile.hold { touch-action: none; }
  .tile.disabled { cursor: default; }
  .tile:focus-visible { box-shadow: inset 0 0 0 2px var(--tile-color); border-radius: var(--ha-card-border-radius, 12px); }
  ha-tile-icon { flex: none; --tile-icon-color: var(--tile-color); }
  .tile.active ha-tile-icon { --tile-icon-opacity: 1; --tile-icon-hover-opacity: 1; }
  .tile.active ha-icon { color: var(--go2rtc-talk-active-icon-color, var(--primary-background-color)); }
  .info { display: flex; flex-direction: column; min-width: 0; flex: 1; }
  .primary, .secondary { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .primary {
    font-size: var(--ha-tile-info-primary-font-size, var(--ha-font-size-m, 14px));
    line-height: var(--ha-tile-info-primary-line-height, var(--ha-line-height-normal, 20px));
    font-weight: var(--ha-tile-info-primary-font-weight, var(--ha-font-weight-medium, 500));
    letter-spacing: var(--ha-tile-info-primary-letter-spacing, 0.1px);
    color: var(--ha-tile-info-primary-color, var(--primary-text-color));
  }
  .secondary {
    font-size: var(--ha-tile-info-secondary-font-size, var(--ha-font-size-s, 12px));
    line-height: var(--ha-tile-info-secondary-line-height, 16px);
    color: var(--ha-tile-info-secondary-color, var(--secondary-text-color));
  }
`;
