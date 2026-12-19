// Validation for URLs handed to the OS browser.
//
// `shell.openExternal` opens whatever it is given, so only a plain HTTPS URL
// is accepted: no other scheme, no embedded credentials, no control characters.

const ALLOWED_PROTOCOL = "https:";

/** Returns a normalized URL string, or null when it must not be opened. */
function parseExternalUrl(raw) {
  if (typeof raw !== "string" || raw.trim() === "") return null;
  // Control characters can smuggle extra arguments or break the shell.
  for (const character of raw) {
    const code = character.codePointAt(0);
    if (code < 0x20 || code === 0x7f) return null;
  }
  let parsed;
  try {
    parsed = new URL(raw.trim());
  } catch (_) {
    return null;
  }
  if (parsed.protocol !== ALLOWED_PROTOCOL) return null;
  if (parsed.username || parsed.password) return null;
  if (!parsed.hostname) return null;
  return raw.trim();
}

module.exports = { parseExternalUrl };
