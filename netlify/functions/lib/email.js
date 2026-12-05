'use strict';

const { CONTACT_EMAIL } = require('./siteConfig.js');

const PRO_SUBSCRIPTION_EUR = Number(process.env.PRO_SUBSCRIPTION_EUR || 13);
const AI_CREDITS_PRO = Number(process.env.AI_CREDITS_PRO || 40);

async function sendProWelcomeEmail(to, name) {
  const apiKey = String(process.env.RESEND_API_KEY || '').trim();
  if (!apiKey) {
    console.log('[email] RESEND_API_KEY not set ? skipping Pro welcome email');
    return { skipped: true };
  }

  const from = String(process.env.RESEND_FROM || 'LexiCoil <noreply@lexicoil.com>').trim();
  const displayName = String(name || 'there').trim() || 'there';

  const html = `
    <div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;color:#111">
      <h1 style="font-size:22px;margin-bottom:8px">Welcome to LexiCoil Pro</h1>
      <p>Hi ${displayName},</p>
      <p>Your subscription is active. <strong>Pro</strong> is now enabled on your account.</p>
      <ul>
        <li><strong>12 exam generations</strong> per month</li>
        <li><strong>${AI_CREDITS_PRO} AI credits</strong> per month</li>
        <li>Personalized vocabulary exams &amp; listening practice</li>
        <li>Full Goethe / Cambridge practice exams</li>
        <li>Priority AI generation</li>
      </ul>
      <p style="font-size:13px;color:#666">Billed monthly at EUR ${PRO_SUBSCRIPTION_EUR}. Cancel anytime from <strong>Account &rarr; Manage subscription</strong> in the app.</p>
      <p><a href="https://lexicoil.com" style="display:inline-block;padding:10px 18px;background:#E8C547;color:#000;text-decoration:none;border-radius:8px;font-weight:700">Open LexiCoil</a></p>
      <p style="font-size:13px;color:#666;margin-top:24px">Questions? Reply to this email or write to ${CONTACT_EMAIL}.</p>
    </div>
  `.trim();

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject: 'LexiCoil Pro activated ? 12 exams/month',
      html,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || data.error || `Resend error ${res.status}`);
  }
  return data;
}

async function sendPasswordResetEmail(to, resetUrl) {
  const apiKey = String(process.env.RESEND_API_KEY || '').trim();
  if (!apiKey) {
    console.log('[email] RESEND_API_KEY not set ? skipping password reset email');
    return { skipped: true };
  }

  const from = String(process.env.RESEND_FROM || 'LexiCoil <noreply@lexicoil.com>').trim();

  const html = `
    <div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;color:#111">
      <h1 style="font-size:22px;margin-bottom:8px">Reset your LexiCoil password</h1>
      <p>We received a request to reset the password for <strong>${to}</strong>.</p>
      <p><a href="${resetUrl}" style="display:inline-block;padding:10px 18px;background:#E8C547;color:#000;text-decoration:none;border-radius:8px;font-weight:700">Choose a new password</a></p>
      <p style="font-size:13px;color:#666">This link expires in 1 hour. If you did not request this, you can ignore this email.</p>
      <p style="font-size:12px;color:#999;word-break:break-all">${resetUrl}</p>
    </div>
  `.trim();

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject: 'Reset your LexiCoil password',
      html,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || data.error || `Resend error ${res.status}`);
  }
  return data;
}

async function sendPaymentFailedEmail(to, name) {
  const apiKey = String(process.env.RESEND_API_KEY || '').trim();
  if (!apiKey) {
    console.log('[email] RESEND_API_KEY not set — skipping payment failed email');
    return { skipped: true };
  }

  const from = String(process.env.RESEND_FROM || 'LexiCoil <noreply@lexicoil.com>').trim();
  const displayName = String(name || 'there').trim() || 'there';
  const portalHint =
    'Open LexiCoil → Account → Manage subscription to update your card in Stripe.';

  const html = `
    <div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;color:#111">
      <h1 style="font-size:22px;margin-bottom:8px">Payment issue on your LexiCoil Pro subscription</h1>
      <p>Hi ${displayName},</p>
      <p>We couldn't process your latest subscription payment. Stripe will retry automatically over the next few days.</p>
      <p><strong>Your Pro access stays active for now.</strong> Please update your payment method to avoid interruption.</p>
      <p><a href="https://lexicoil.com" style="display:inline-block;padding:10px 18px;background:#E8C547;color:#000;text-decoration:none;border-radius:8px;font-weight:700">Open LexiCoil</a></p>
      <p style="font-size:13px;color:#666">${portalHint}</p>
      <p style="font-size:13px;color:#666;margin-top:24px">Questions? Reply to this email or write to ${CONTACT_EMAIL}.</p>
    </div>
  `.trim();

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject: 'Action needed: update your LexiCoil Pro payment method',
      html,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || data.error || `Resend error ${res.status}`);
  }
  return data;
}

async function sendSignupConfirmationEmail(to, name, verifyUrl) {
  const apiKey = String(process.env.RESEND_API_KEY || '').trim();
  if (!apiKey) {
    console.log('[email] RESEND_API_KEY not set — skipping signup confirmation email');
    return { skipped: true };
  }

  const from = String(process.env.RESEND_FROM || 'LexiCoil <noreply@lexicoil.com>').trim();
  const displayName = String(name || 'there').trim() || 'there';

  const html = `
    <div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;color:#111">
      <h1 style="font-size:22px;margin-bottom:8px">Confirm your LexiCoil account</h1>
      <p>Hi ${displayName},</p>
      <p>Thanks for signing up. Confirm your email to activate your account and start using LexiCoil.</p>
      <p><a href="${verifyUrl}" style="display:inline-block;padding:10px 18px;background:#E8C547;color:#000;text-decoration:none;border-radius:8px;font-weight:700">Confirm email</a></p>
      <p style="font-size:13px;color:#666">This link expires in 24 hours. If you did not create an account, you can ignore this email.</p>
      <p style="font-size:12px;color:#999;word-break:break-all">${verifyUrl}</p>
    </div>
  `.trim();

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject: 'Confirm your LexiCoil account',
      html,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || data.error || `Resend error ${res.status}`);
  }
  return data;
}

/** Plain-text operations alert to OPS_ALERT_EMAIL (no-op when either env var is missing). */
async function sendOpsAlertEmail(subject, text) {
  const apiKey = String(process.env.RESEND_API_KEY || '').trim();
  const to = String(process.env.OPS_ALERT_EMAIL || '').trim();
  if (!apiKey || !to) return { skipped: true };

  const from = String(process.env.RESEND_FROM || 'LexiCoil <noreply@lexicoil.com>').trim();
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from, to: [to], subject: `[LexiCoil ops] ${subject}`, text }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || data.error || `Resend error ${res.status}`);
  }
  return data;
}

module.exports = {
  sendProWelcomeEmail,
  sendPasswordResetEmail,
  sendPaymentFailedEmail,
  sendSignupConfirmationEmail,
  sendOpsAlertEmail,
};
