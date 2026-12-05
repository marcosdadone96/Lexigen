'use strict';

// LexiCoil — supabase-keepalive.js
// Scheduled function (every 6 h, netlify.toml).
//
// The Supabase project is on the free plan, which pauses a project after about a
// week without activity. It was paused three times (23 sep, Nov, 5 dec 2026), and
// while paused, Supabase and Google accounts cannot sign in.
//
// 1. Keep it awake: a real database read through PostgREST every run.
// 2. If the read fails, ask the Supabase Management API for the project status and,
//    when it is paused (INACTIVE), request a restore. Needs SUPABASE_ACCESS_TOKEN
//    (a personal access token of an org Owner); without it we only report.
// 3. Leave a summary in Blobs (`supabase-keepalive:last` / `:history`) and, when
//    something is wrong, e-mail OPS_ALERT_EMAIL.

const { getStoreForEvent } = require('./lib/blobStore.js');
const { sendOpsAlertEmail } = require('./lib/email.js');

const MGMT_API = 'https://api.supabase.com/v1';
const LAST_KEY = 'supabase-keepalive:last';
const HISTORY_KEY = 'supabase-keepalive:history';
const HISTORY_MAX = 60;
// Table read on every run; any table works, the point is that Postgres answers.
const PING_TABLE = 'lc_ai_generations';

function env(name) {
  return String(process.env[name] || '').trim();
}

/** `https://<ref>.supabase.co` -> `<ref>` (null for custom domains). */
function projectRefFromUrl(url) {
  try {
    const host = new URL(url).hostname;
    const m = host.match(/^([a-z0-9]+)\.supabase\.co$/i);
    return m ? m[1] : null;
  } catch (_) {
    return null;
  }
}

async function pingDatabase(url, serviceKey) {
  const base = url.replace(/\/$/, '');
  try {
    const res = await fetch(`${base}/rest/v1/${PING_TABLE}?select=id&limit=1`, {
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
      signal: AbortSignal.timeout(10000),
    });
    return { ok: res.ok, status: res.status };
  } catch (err) {
    const code = err?.cause?.code || err?.code || err?.name || 'fetch_failed';
    return { ok: false, status: 0, error: String(code) };
  }
}

async function mgmt(path, token, method = 'GET') {
  const res = await fetch(`${MGMT_API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

async function recordRun(store, run) {
  if (!store) return;
  try {
    await store.setJSON(LAST_KEY, run);
    let history = [];
    try {
      history = (await store.get(HISTORY_KEY, { type: 'json' })) || [];
    } catch (_) {
      history = [];
    }
    if (!Array.isArray(history)) history = [];
    history.unshift(run);
    await store.setJSON(HISTORY_KEY, history.slice(0, HISTORY_MAX));
  } catch (err) {
    console.error('[keepalive] could not record run:', err.message);
  }
}

async function alert(subject, run) {
  try {
    await sendOpsAlertEmail(subject, `${subject}\n\n${JSON.stringify(run, null, 2)}`);
  } catch (err) {
    console.error('[keepalive] alert e-mail failed:', err.message);
  }
}

async function keepalive() {
  const run = { at: new Date().toISOString() };
  const url = env('SUPABASE_URL');
  const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) {
    return { ...run, ok: false, result: 'not_configured' };
  }

  const ping = await pingDatabase(url, serviceKey);
  run.ping = ping;
  if (ping.ok) return { ...run, ok: true, result: 'awake' };

  const ref = projectRefFromUrl(url);
  const token = env('SUPABASE_ACCESS_TOKEN');
  if (!ref || !token) {
    return { ...run, ok: false, result: 'down_no_restore_token' };
  }

  let status;
  try {
    const info = await mgmt(`/projects/${ref}`, token);
    if (!info.ok) return { ...run, ok: false, result: 'mgmt_api_error', mgmtStatus: info.status };
    status = String(info.data?.status || '');
  } catch (err) {
    return { ...run, ok: false, result: 'mgmt_api_unreachable', error: String(err.message || err).slice(0, 200) };
  }
  run.projectStatus = status;

  if (status !== 'INACTIVE') {
    // Restoring/coming up, or healthy and the ping hit a blip: nothing to do this run.
    return { ...run, ok: false, result: 'down_not_paused' };
  }

  try {
    const r = await mgmt(`/projects/${ref}/restore`, token, 'POST');
    return { ...run, ok: false, result: r.ok ? 'restore_requested' : 'restore_failed', restoreStatus: r.status };
  } catch (err) {
    return { ...run, ok: false, result: 'restore_failed', error: String(err.message || err).slice(0, 200) };
  }
}

exports.handler = async (event) => {
  const store = getStoreForEvent(event);
  const run = await keepalive();
  console.log('[keepalive]', JSON.stringify(run));
  await recordRun(store, run);
  if (!run.ok && run.result !== 'not_configured') {
    await alert(`Supabase: ${run.result}`, run);
  }
  return { statusCode: 200, body: JSON.stringify(run) };
};

exports._test = { keepalive, projectRefFromUrl, LAST_KEY, HISTORY_KEY };
