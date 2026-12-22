/**
 * dialog-styles: CSS for the Reply card's pop-up. It borrows Home Assistant's dialog theme
 * variables (surface, corner radius, backdrop, fonts, primary colour) so it looks like the
 * pop-ups HA draws itself, under whatever theme is active.
 * In:  nothing
 * Out: DIALOG_STYLES (string)
 */
export const DIALOG_STYLES = `
  dialog.reply {
    box-sizing: border-box;
    width: min(560px, calc(100vw - 32px));
    max-width: none;
    /* Near the top, so the on-screen keyboard never covers the box. */
    margin: max(16px, 8vh) auto auto;
    padding: 24px 24px 16px;
    border: none;
    border-radius: var(--ha-dialog-border-radius, var(--ha-border-radius-3xl, 24px));
    background: var(--ha-dialog-surface-background, var(--card-background-color, var(--primary-background-color)));
    color: var(--primary-text-color);
    font-family: var(--ha-font-family-body, inherit);
    box-shadow: var(--ha-dialog-box-shadow, 0 8px 32px rgba(0, 0, 0, 0.4));
  }
  dialog.reply::backdrop { background: var(--ha-dialog-scrim-color, rgba(0, 0, 0, 0.6)); }
  dialog.reply form { display: flex; flex-direction: column; gap: 16px; margin: 0; }
  dialog.reply .head { display: flex; align-items: center; gap: 8px; }
  dialog.reply h2 {
    flex: 1; margin: 0;
    font-size: var(--ha-font-size-xl, 22px);
    font-weight: var(--ha-font-weight-normal, 400);
    line-height: var(--ha-line-height-condensed, 28px);
  }
  dialog.reply .close {
    display: flex; align-items: center; justify-content: center;
    width: 40px; height: 40px; padding: 0; border: none; border-radius: 50%;
    background: none; color: var(--secondary-text-color); cursor: pointer;
  }
  dialog.reply .close:hover { background: var(--secondary-background-color); }
  dialog.reply input {
    box-sizing: border-box; width: 100%;
    padding: 14px 16px;
    border: 1px solid var(--outline-color, var(--divider-color));
    border-radius: var(--ha-border-radius-md, 8px);
    background: var(--input-fill-color, var(--secondary-background-color));
    color: var(--primary-text-color);
    font: inherit; font-size: var(--ha-font-size-l, 16px);
    outline: none;
  }
  dialog.reply input:focus { border-color: var(--primary-color); box-shadow: inset 0 0 0 1px var(--primary-color); }
  dialog.reply .count { margin-top: -10px; text-align: right; font-size: var(--ha-font-size-s, 12px); color: var(--secondary-text-color); }
  dialog.reply .actions { display: flex; justify-content: flex-end; gap: 8px; }
  dialog.reply .actions button {
    min-width: 72px; padding: 10px 16px; border: none;
    border-radius: var(--ha-border-radius-pill, 9999px);
    font: inherit; font-weight: var(--ha-font-weight-medium, 500);
    cursor: pointer;
  }
  dialog.reply .cancel { background: none; color: var(--primary-color); }
  dialog.reply .send { background: var(--primary-color); color: var(--text-primary-color, #fff); }
  dialog.reply .send:disabled { opacity: 0.38; cursor: default; }
`;
