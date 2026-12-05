'use strict';

/**
 * Real client IP for rate limits and guest quotas.
 *
 * The first value of X-Forwarded-For is whatever the client sent: anyone can
 * put `X-Forwarded-For: 1.2.3.4` on a request and get a fresh IP bucket per
 * request, which bypasses every per-IP limit (including guest AI quota, i.e.
 * Claude spend). Netlify sets `x-nf-client-connection-ip` itself from the TCP
 * connection, so it is the only header we trust when present.
 *
 * Fallbacks (only when Netlify's header is missing, e.g. `npm start` locally):
 * the LAST X-Forwarded-For hop (the one added by the nearest proxy, not by
 * the client), then `client-ip`.
 */

function header(event, name) {
  const headers = (event && event.headers) || {};
  if (headers[name] != null) return String(headers[name]);
  const lower = name.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower) return String(headers[key]);
  }
  return '';
}

function clientIp(event) {
  const nf = header(event, 'x-nf-client-connection-ip').trim();
  if (nf) return nf;

  const hops = header(event, 'x-forwarded-for')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (hops.length) return hops[hops.length - 1];

  return header(event, 'client-ip').trim() || 'unknown';
}

module.exports = { clientIp };
