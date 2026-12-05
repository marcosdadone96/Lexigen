// Client IP must come from Netlify's own header, never from a client-supplied
// X-Forwarded-For: otherwise every per-IP limit (guest AI quota included) can be
// bypassed by sending a different fake IP on each request.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { clientIp } = require('../../../netlify/functions/lib/clientIp.js');
const { ipHash } = require('../../../netlify/functions/lib/ipRateLimit.js');

const REAL = '198.51.100.7';
let n = 0;
function check(name, fn) { fn(); n += 1; console.log('ok -', name); }

check('prefers x-nf-client-connection-ip over a spoofed X-Forwarded-For', () => {
  const ev = { headers: { 'x-forwarded-for': '1.2.3.4, ' + REAL, 'x-nf-client-connection-ip': REAL } };
  assert.equal(clientIp(ev), REAL);
});

check('rotating fake X-Forwarded-For does not change the rate-limit bucket', () => {
  const a = ipHash({ headers: { 'x-forwarded-for': '1.1.1.1', 'x-nf-client-connection-ip': REAL } });
  const b = ipHash({ headers: { 'x-forwarded-for': '2.2.2.2', 'x-nf-client-connection-ip': REAL } });
  assert.equal(a, b);
});

check('header lookup is case-insensitive', () => {
  assert.equal(clientIp({ headers: { 'X-Nf-Client-Connection-Ip': REAL } }), REAL);
});

check('without Netlify header, uses the last X-Forwarded-For hop (proxy-added), not the first', () => {
  assert.equal(clientIp({ headers: { 'x-forwarded-for': '1.2.3.4, ' + REAL } }), REAL);
  assert.equal(clientIp({ headers: { 'X-Forwarded-For': REAL } }), REAL);
});

check('falls back to client-ip, then unknown', () => {
  assert.equal(clientIp({ headers: { 'client-ip': REAL } }), REAL);
  assert.equal(clientIp({ headers: {} }), 'unknown');
  assert.equal(clientIp({}), 'unknown');
  assert.equal(clientIp(null), 'unknown');
});

console.log(`clientIp: ${n}/${n} ok`);
