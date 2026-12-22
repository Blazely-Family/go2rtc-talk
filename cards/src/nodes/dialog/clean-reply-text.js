/**
 * clean-reply-text: tidies what someone typed before it is spoken.
 * Trims the ends, turns runs of spaces and line breaks into single spaces, and cuts it to the
 * longest message allowed. Nothing left (only spaces) means there is nothing to send.
 * In:  raw text, maxLength (number)
 * Out: the text to speak, or null when there is nothing to send
 */
export function cleanReplyText(raw, maxLength) {
  const text = String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, maxLength).trim();
  return text || null;
}
