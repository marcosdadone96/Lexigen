'use strict';

const { randomBytes } = require('crypto');
const { getStoreForEvent } = require('./lib/blobStore.js');
const { normalizeEmail, userKey } = require('./lib/authLib.js');
const { corsHeaders, parseJsonBody, jsonResponse } = require('./lib/http.js');
const { getSiteUrl, appEntryUrl } = require('./lib/siteConfig.js');
const { sendPasswordResetEmail } = require('./lib/email.js');
const { checkIpRateLimit, recordIpRateLimitHit } = require('./lib/ipRateLimit.js');
const { readSupabaseEnv, supabaseRecover } = require('./lib/supabaseAuthRest.js');

// Each call can send an email: without a cap this endpoint is a mail bomb aimed at any address.
const FORGOT_LIMIT = 5;
const FORGOT_WINDOW_MS = 60 * 60 * 1000;
const PER_EMAIL_COOLDOWN_MS = 2 * 60 * 1000;

const GENERIC_MSG =
  'If that email exists, a reset link was sent. Check your spam or junk folder if it does not arrive in a few minutes.';

/**
 * Which system owns the password, and therefore who must send the reset mail.
 *
 * Until Dec 2026 the browser called Supabase directly whenever the SDK was loaded,
 * so accounts whose password lives in Blobs (`passwordHash`) never got a mail:
 * GoTrue answers 200 for addresses it does not know. The server decides now.
 *   - legacy: Blobs user with a local password  -> our token + Resend
 *   - supabase: everything else (Supabase-only or mirrored profile) -> GoTrue /recover
 */
function resetRoute(user) {
  return user?.passwordHash ? 'legacy' : 'supabase';
}

exports.handler = async (event) => {
  const cors = corsHeaders(event);
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: cors };
  if (event.httpMethod !== 'POST') {
    return jsonResponse(405, cors, { error: 'method_not_allowed' });
  }

  let body;
  try {
    body = parseJsonBody(event);
  } catch (_) {
    return jsonResponse(400, cors, { error: 'invalid_json' });
  }

  const email = normalizeEmail(body.email);
  if (!email) {
    return jsonResponse(400, cors, { error: 'invalid_email' });
  }

  const store = getStoreForEvent(event);
  const rl = await checkIpRateLimit(store, event, 'ratelimit_forgot', {
    limit: FORGOT_LIMIT,
    windowMs: FORGOT_WINDOW_MS,
  });
  if (!rl.ok) {
    return jsonResponse(429, cors, { error: 'too_many_attempts' });
  }
  await recordIpRateLimitHit(store, { ...rl, windowMs: FORGOT_WINDOW_MS });

  let user = null;
  try {
    user = await store.get(userKey(email), { type: 'json' });
  } catch (_) {
    user = null;
  }

  // One mail per address every 2 minutes, whatever the caller's IP. Same generic answer
  // either way, so this does not reveal whether the address has an account.
  let recent = null;
  try {
    recent = await store.get(`reset_sent:${email}`, { type: 'json' });
  } catch (_) {
    recent = null;
  }
  const coolingDown = recent?.at && Date.now() - recent.at < PER_EMAIL_COOLDOWN_MS;

  if (coolingDown) {
    return jsonResponse(200, cors, { ok: true, message: GENERIC_MSG });
  }

  if (resetRoute(user) === 'supabase') {
    const { supabaseUrl, supabaseAnonKey, configured } = readSupabaseEnv();
    if (configured) {
      await store.setJSON(`reset_sent:${email}`, { at: Date.now() });
      // Same landing the browser SDK used: /confirmacion handles type=recovery.
      const redirectTo = `${getSiteUrl().replace(/\/$/, '')}/confirmacion?type=recovery`;
      const r = await supabaseRecover(supabaseUrl, supabaseAnonKey, email, redirectTo);
      if (r.ok) return jsonResponse(200, cors, { ok: true, message: GENERIC_MSG });
      console.error('[auth-forgot] Supabase recover failed, falling back to local link:', r.error);
    }
    // Supabase down or not configured (11 nov 2026): a profile mirrored in Blobs
    // still gets a local link, and auth-reset gives it a Blobs password.
  }

  if (user) {
    await store.setJSON(`reset_sent:${email}`, { at: Date.now() });
    const token = randomBytes(24).toString('hex');
    const exp = Date.now() + 60 * 60 * 1000;
    await store.setJSON(`reset:${token}`, { email, exp }, { metadata: { ttl: 3600 } });
    const resetUrl = `${appEntryUrl()}?reset=${token}`;
    try {
      await sendPasswordResetEmail(email, resetUrl);
    } catch (err) {
      console.error('[auth-forgot] email failed:', err.message);
    }
  }

  return jsonResponse(200, cors, { ok: true, message: GENERIC_MSG });
};

exports.resetRoute = resetRoute;
