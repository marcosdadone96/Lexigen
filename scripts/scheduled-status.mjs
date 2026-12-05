#!/usr/bin/env node
/**
 * Read-only: how did the scheduled functions go?
 *   - stripe-reconcile   (02:00 UTC)  -> reconcile:history
 *   - supabase-keepalive (every 6 h)  -> supabase-keepalive:history
 *
 * Both store a summary of each run in Blobs (counts and states only). Their
 * function logs are only visible in the site owner's Netlify dashboard, and the
 * free plan cannot add team members.
 *
 *   node scripts/scheduled-status.mjs            # last runs of both
 *   node scripts/scheduled-status.mjs --json     # raw histories
 *
 * Needs NETLIFY_API_TOKEN (or NETLIFY_AUTH_TOKEN) and NETLIFY_SITE_ID, from .env or the shell.
 * Reads only the reconcile:* and supabase-keepalive:* history keys. Exit code 1 if
 * either job is late or its last run failed.
 */
import { createRequire } from 'node:module';
import { loadEnvFile } from './lib/loadEnv.mjs';

loadEnvFile();
const require = createRequire(import.meta.url);
const { getStore } = require('@netlify/blobs');

const token = process.env.NETLIFY_API_TOKEN || process.env.NETLIFY_AUTH_TOKEN;
const siteID = process.env.NETLIFY_SITE_ID;
if (!token || !siteID) {
  console.error('Faltan NETLIFY_API_TOKEN (o NETLIFY_AUTH_TOKEN) y NETLIFY_SITE_ID.');
  process.exit(2);
}

const store = getStore({ name: 'lexicoil-data', siteID, token });
const reconcile = (await store.get('reconcile:history', { type: 'json' })) || [];
const keepalive = (await store.get('supabase-keepalive:history', { type: 'json' })) || [];

// process.exitCode, not process.exit(): exiting with fetch sockets still open aborts
// Node on Windows (libuv assertion in async.c).
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ reconcile, keepalive }, null, 2));
} else {
  section('Revisión nocturna de Stripe (02:00 UTC)', reconcile, 26, (r) => {
    if (r.skipped) return `omitida: ${r.skipped}`;
    const s = r.stats || {};
    return `subs ${s.subscriptions ?? '?'} · revisados ${s.checked ?? '?'} · activados ${s.activated ?? '?'} · revocados ${s.revoked ?? '?'} · errores ${s.errors ?? '?'} · IA purgadas ${s.generationsPurged ?? '?'}${s.purgeFailed ? ' (purga falló)' : ''}`;
  });
  section('Supabase despierto (cada 6 h)', keepalive, 7, (r) =>
    `${r.result}${r.projectStatus ? ` · estado ${r.projectStatus}` : ''}${r.ping && !r.ping.ok ? ` · ping ${r.ping.status || r.ping.error}` : ''}`);
}

function section(title, history, maxHours, describe) {
  console.log(`\n== ${title}`);
  if (!history.length) {
    console.log('   Sin ejecuciones registradas todavía.');
    return;
  }
  for (const r of history.slice(0, 8)) {
    console.log(`   ${r.ok ? 'OK   ' : 'FALLO'} ${r.at}  ${describe(r)}${r.error ? `  — ${r.error}` : ''}`);
  }
  const hoursSince = (Date.now() - Date.parse(history[0].at)) / 36e5;
  if (hoursSince > maxHours) {
    console.log(`   ⚠ La última ejecución fue hace ${Math.round(hoursSince)} h: la tarea programada no está corriendo.`);
    process.exitCode = 1;
  }
  if (!history[0].ok) process.exitCode = 1;
}
