#!/usr/bin/env node
/**
 * Read-only: how did the nightly Stripe reconcile (02:00 UTC) go?
 *
 * stripe-reconcile.js stores a summary of each run in Blobs (`reconcile:last`,
 * `reconcile:history`, counts only). Its function logs are only visible in the
 * site owner's Netlify dashboard, and the free plan cannot add team members.
 *
 *   node scripts/reconcile-status.mjs            # last runs
 *   node scripts/reconcile-status.mjs --json     # raw history
 *
 * Needs NETLIFY_API_TOKEN (or NETLIFY_AUTH_TOKEN) and NETLIFY_SITE_ID, from .env or the shell.
 * Reads only the two reconcile:* keys.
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
const history = (await store.get('reconcile:history', { type: 'json' })) || [];

// process.exitCode, not process.exit(): exiting with fetch sockets still open aborts
// Node on Windows (libuv assertion in async.c).
if (process.argv.includes('--json')) {
  console.log(JSON.stringify(history, null, 2));
} else if (!history.length) {
  console.log('Sin ejecuciones registradas todavía (el resumen existe desde el PR que lo añadió; la primera es a las 02:00 UTC).');
} else {
  report(history);
}

function report(history) {
  for (const r of history.slice(0, 10)) {
    const s = r.stats || {};
    const state = r.ok ? 'OK   ' : 'FALLO';
    const detail = r.skipped
      ? `omitida: ${r.skipped}`
      : `subs ${s.subscriptions ?? '?'} · revisados ${s.checked ?? '?'} · activados ${s.activated ?? '?'} · revocados ${s.revoked ?? '?'} · errores ${s.errors ?? '?'} · IA purgadas ${s.generationsPurged ?? '?'}${s.purgeFailed ? ' (purga falló)' : ''}`;
    console.log(`${state} ${r.at}  ${detail}${r.error ? `  — ${r.error}` : ''}`);
  }

  const hoursSince = (Date.now() - Date.parse(history[0].at)) / 36e5;
  if (hoursSince > 26) {
    console.log(`\n⚠ La última ejecución fue hace ${Math.round(hoursSince)} h: el cron de las 02:00 UTC no está corriendo.`);
    process.exitCode = 1;
  }
  if (!history[0].ok) process.exitCode = 1;
}
