/* Build-time Supabase connection — tells the two builds apart.
 *
 * BLANK (as shipped in this repository):
 *   HomeBuild Ledger is a local-only app. It opens straight into a workspace
 *   stored entirely in this browser (IndexedDB) — no account, no sign-in and
 *   no Supabase connection of any kind.
 *
 * FILLED IN (your deployed website build):
 *   Visitors sign in with Supabase and their ledger syncs to your project.
 *   The sign-in screen also offers "Use locally on this device" as a fallback.
 *
 * Only the public anon / publishable key belongs here — never a service-role
 * or secret key. Keep this file blank in the public repository and fill it
 * only in the copy you deploy. See README.md → "Connect Supabase" and
 * "Publish the app".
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
