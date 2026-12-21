/*
 * Tony Wang · Private Space — login-ID helpers
 *
 * The owner chooses a display Login ID (for example "Ricky Mak") and a
 * password for each relative. Supabase Auth expects an email address, so the
 * browser derives a deterministic, non-deliverable internal address from the
 * normalised Login ID. Relatives never type or see this internal address.
 *
 * This is only a naming/derivation rule. Password verification and password
 * hashing are handled by Supabase Auth, never by this file.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.TonyAuth = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const AUTH_EMAIL_DOMAIN = "members.tonywsl.invalid";

  /** Normalise a Login ID: Unicode-compatible, trim/collapse spaces, case-insensitive. */
  function normalizeLoginId(value) {
    if (typeof value !== "string") return "";
    return value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
  }

  function hex(buffer) {
    return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  /**
   * Async because browsers expose SHA-256 through Web Crypto.
   * The first 32 hex chars keep the local part comfortably below 64 chars.
   */
  async function deriveAuthEmail(loginId) {
    const loginKey = normalizeLoginId(loginId);
    if (!loginKey) throw new Error("Login ID is required.");
    if (!globalThis.crypto || !globalThis.crypto.subtle) {
      throw new Error("Web Crypto is unavailable. Open the site via file:// in Chrome/Edge or HTTPS.");
    }
    const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(loginKey));
    return `m_${hex(digest).slice(0, 32)}@${AUTH_EMAIL_DOMAIN}`;
  }

  return { AUTH_EMAIL_DOMAIN, normalizeLoginId, deriveAuthEmail };
});
