/**
 * reply-dialog: the Reply card's pop-up. A heading, a close button, one text box, Cancel and Send.
 * Enter sends (the on-screen keyboard shows a Send key); the Send button is there for keyboards
 * that have no Enter. Cancel, the close button, Escape or a tap outside closes it without sending.
 * It uses the browser's own modal <dialog>, so it sits above the dashboard on this screen only;
 * nothing goes through Home Assistant until something is actually sent.
 * In:  host (the card's shadow root, where the dialog lives),
 *      { title, placeholder, sendLabel, maxLength } (read-reply-config `dialog`)
 * Out: { result: Promise<string|null> (the cleaned text, or null if closed without sending),
 *        close() (closes it without sending, e.g. when the card leaves the screen) }
 */
import { cleanReplyText } from "./clean-reply-text.js";
import { DIALOG_STYLES } from "./dialog-styles.js";

let nextId = 0;

/** A tap on the backdrop reaches the <dialog> itself, as does one on its padding: only the first is "outside". */
function outside(dialog, event) {
  const box = dialog.getBoundingClientRect();
  return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
}

function buildDialog(host, { title, placeholder, sendLabel, maxLength }) {
  if (!host.querySelector("style[data-reply-dialog]")) {
    const style = document.createElement("style");
    style.dataset.replyDialog = "";
    style.textContent = DIALOG_STYLES;
    host.appendChild(style);
  }
  const id = `reply-title-${nextId++}`;
  const dialog = document.createElement("dialog");
  dialog.className = "reply";
  dialog.setAttribute("aria-labelledby", id);
  dialog.innerHTML = `
    <form method="dialog">
      <div class="head">
        <h2 id="${id}"></h2>
        <button type="button" class="close" aria-label="Close"><ha-icon icon="mdi:close"></ha-icon></button>
      </div>
      <input type="text" autocomplete="off" autocapitalize="sentences" enterkeyhint="send" spellcheck="true">
      <div class="count"></div>
      <div class="actions">
        <button type="button" class="cancel">Cancel</button>
        <button type="submit" class="send" disabled></button>
      </div>
    </form>`;
  dialog.querySelector("h2").textContent = title;
  dialog.querySelector(".send").textContent = sendLabel;
  const input = dialog.querySelector("input");
  input.placeholder = placeholder;
  input.maxLength = maxLength;
  host.appendChild(dialog);
  return {
    dialog,
    form: dialog.querySelector("form"),
    input,
    count: dialog.querySelector(".count"),
    send: dialog.querySelector(".send"),
    cancel: dialog.querySelector(".cancel"),
    close: dialog.querySelector(".close"),
  };
}

export function openReplyDialog(host, options) {
  const parts = buildDialog(host, options);
  let settle;
  const result = new Promise((resolve) => { settle = resolve; });
  let done = false;

  const finish = (text) => {
    if (done) return;
    done = true;
    parts.input.blur(); // drops the on-screen keyboard
    if (parts.dialog.open) parts.dialog.close();
    parts.dialog.remove();
    settle(text);
  };

  const refresh = () => {
    const text = cleanReplyText(parts.input.value, options.maxLength);
    parts.send.disabled = !text;
    parts.count.textContent = `${parts.input.value.length} / ${options.maxLength}`;
  };

  parts.input.addEventListener("input", refresh);
  parts.form.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = cleanReplyText(parts.input.value, options.maxLength);
    if (text) finish(text);
  });
  parts.cancel.addEventListener("click", () => finish(null));
  parts.close.addEventListener("click", () => finish(null));
  parts.dialog.addEventListener("cancel", (e) => { e.preventDefault(); finish(null); }); // Escape
  parts.dialog.addEventListener("click", (e) => { if (e.target === parts.dialog && outside(parts.dialog, e)) finish(null); });
  parts.dialog.addEventListener("close", () => finish(null));

  refresh();
  parts.dialog.showModal();
  parts.input.focus();
  return { result, close: () => finish(null) };
}
