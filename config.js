/* Build-time Supabase connection.
 *
 * Only the public anon / publishable key belongs here — never a service-role
 * or secret key. This file intentionally ships with blank values so the public
 * repository contains no credentials. On first launch the app then shows a
 * "Connect Supabase" setup screen and stores what you enter in this browser's
 * localStorage.
 *
 * For a public demo deployment, point these at a dedicated demo Supabase
 * project — never your personal project — and see README.md → "Security and
 * data model" and "Deploy a public demo".
 *
 * captchaSiteKey is optional. Set it to a Cloudflare Turnstile site key when
 * Supabase Auth → Attack Protection → CAPTCHA is enabled. The matching secret
 * key stays in Supabase and is never placed in this repository.
 */
window.HOMEBUILD_SUPABASE = {
  url: '',
  anonKey: '',
  captchaSiteKey: '',
};
