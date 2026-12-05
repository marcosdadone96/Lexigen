#!/usr/bin/env node
/**
 * supabase-keepalive: keeps the free-plan project awake and restores it when paused.
 * Offline: in-memory Blobs store, stubbed fetch and mailer.
 *   node scripts/test-supabase-keepalive.mjs
 */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const FN = (p) => require.resolve(`../netlify/functions/${p}`);

const mem = new Map();
const store = {
  async get(key) { return mem.has(key) ? JSON.parse(mem.get(key)) : null; },
  async setJSON(key, value) { mem.set(key, JSON.stringify(value)); },
};
const stub = (rel, exports) => {
  const p = FN(rel);
  require.cache[p] = { id: p, filename: p, loaded: true, exports };
};
stub('lib/blobStore.js', { getStoreForEvent: () => store, STORE_NAME: 'lexicoil-data' });
const alerts = [];
stub('lib/email.js', { sendOpsAlertEmail: async (subject) => { alerts.push(subject); } });

process.env.SUPABASE_URL = 'https://abcref123.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';
delete process.env.SUPABASE_ACCESS_TOKEN;

const calls = [];
let scenario = 'awake';
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  calls.push(`${init.method || 'GET'} ${u}`);
  if (u.startsWith('https://abcref123.supabase.co/rest/v1/')) {
    if (scenario === 'awake') return { ok: true, status: 200, json: async () => [] };
    const e = new TypeError('fetch failed'); e.cause = { code: 'ENOTFOUND' }; throw e;
  }
  if (u === 'https://api.supabase.com/v1/projects/abcref123') {
    const status = scenario === 'paused' ? 'INACTIVE' : 'RESTORING';
    return { ok: true, status: 200, json: async () => ({ status }) };
  }
  if (u === 'https://api.supabase.com/v1/projects/abcref123/restore') return { ok: true, status: 200, json: async () => ({}) };
  return { ok: false, status: 404, json: async () => ({}) };
};

const { handler, _test } = require(FN('supabase-keepalive.js'));

let failed = 0;
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failed += 1;
};
const run = async () => JSON.parse((await handler({})).body);

check('ref from project URL', _test.projectRefFromUrl('https://abcref123.supabase.co') === 'abcref123');
check('no ref for a custom domain', _test.projectRefFromUrl('https://db.example.com') === null);

let r = await run();
check('awake: a real PostgREST read, no alert', r.ok && r.result === 'awake' && calls.some((c) => c.includes('/rest/v1/lc_ai_generations')) && alerts.length === 0, r.result);
check('awake: summary stored', JSON.parse(mem.get(_test.LAST_KEY)).result === 'awake');

scenario = 'paused';
calls.length = 0;
r = await run();
check('down without SUPABASE_ACCESS_TOKEN: reports, never calls the Management API',
  r.result === 'down_no_restore_token' && !calls.some((c) => c.includes('api.supabase.com')) && alerts.length === 1, r.result);

process.env.SUPABASE_ACCESS_TOKEN = 'sbp_test';
calls.length = 0;
r = await run();
check('paused (INACTIVE) with token: restore requested',
  r.result === 'restore_requested' && calls.includes('POST https://api.supabase.com/v1/projects/abcref123/restore'), r.result);
check('restore sends an alert e-mail', alerts.length === 2 && /restore_requested/.test(alerts[1]), alerts.join(' | '));

scenario = 'restoring';
calls.length = 0;
r = await run();
check('already restoring: no second restore', r.result === 'down_not_paused' && !calls.some((c) => c.endsWith('/restore')), r.result);

const hist = JSON.parse(mem.get(_test.HISTORY_KEY));
check('history newest first', hist.length === 4 && hist[0].result === 'down_not_paused' && hist[3].result === 'awake');
check('summary holds no secrets', !/service-key|sbp_test/.test(mem.get(_test.HISTORY_KEY)));

delete process.env.SUPABASE_ACCESS_TOKEN;
console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exitCode = failed ? 1 : 0;
