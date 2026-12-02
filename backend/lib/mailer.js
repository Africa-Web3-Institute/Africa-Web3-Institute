// Email sending for the newsletter (any SMTP service: Google Workspace, Microsoft 365, Zoho,
// Resend, SendGrid, Mailgun, a hosting provider's mailbox…). Configure in the hosting variables:
//   SMTP_HOST, SMTP_PORT (587 or 465), SMTP_USER, SMTP_PASS
//   EMAIL_FROM      default: Africa Web3 Institute <info@africaweb3institute.org>
//   EMAIL_REPLY_TO  default: info@africaweb3institute.org
//   PUBLIC_SITE_URL default: first FRONTEND_URL, else https://africaweb3institute.org
//   PUBLIC_API_URL  optional; otherwise worked out from the incoming request
import nodemailer from 'nodemailer';
import crypto from 'crypto';
import { JWT_SECRET } from '../middleware/auth.js';

export const MAIN_EMAIL = 'info@africaweb3institute.org';
export const EMAIL_FROM = process.env.EMAIL_FROM || `Africa Web3 Institute <${MAIN_EMAIL}>`;
export const EMAIL_REPLY_TO = process.env.EMAIL_REPLY_TO || MAIN_EMAIL;

const smtp = () => {
  const port = Number(process.env.SMTP_PORT || 587);
  return {
    host: (process.env.SMTP_HOST || '').trim(),
    port,
    secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465,
    user: (process.env.SMTP_USER || '').trim(),
    pass: process.env.SMTP_PASS || '',
  };
};

export const emailConfigured = () => {
  const c = smtp();
  return !!(c.host && c.user && c.pass);
};

let transport = null;
const getTransport = () => {
  if (!transport) {
    const c = smtp();
    transport = nodemailer.createTransport({
      host: c.host, port: c.port, secure: c.secure,
      auth: { user: c.user, pass: c.pass },
      pool: true, maxConnections: 2, maxMessages: 100,
    });
  }
  return transport;
};

export const verifyEmail = async () => {
  if (!emailConfigured()) return { ok: false, error: 'Email sending is not set up yet (SMTP_HOST, SMTP_USER, SMTP_PASS).' };
  try {
    await getTransport().verify();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
};

export const sendMail = (message) =>
  getTransport().sendMail({ from: EMAIL_FROM, replyTo: EMAIL_REPLY_TO, ...message });

export const emailStatus = () => ({
  configured: emailConfigured(),
  from: EMAIL_FROM,
  replyTo: EMAIL_REPLY_TO,
  host: smtp().host || null,
});

// ── Links ─────────────────────────────────────────────────────────────────

export const siteUrl = () =>
  (process.env.PUBLIC_SITE_URL || (process.env.FRONTEND_URL || '').split(',')[0] || 'https://africaweb3institute.org').trim().replace(/\/+$/, '');

export const apiUrl = (req) => {
  if (process.env.PUBLIC_API_URL) return process.env.PUBLIC_API_URL.replace(/\/+$/, '');
  const proto = (req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  return `${proto}://${req.get('host')}/api`;
};

// Unsubscribe links carry a signature, so nobody can unsubscribe someone else
export const unsubscribeToken = (email) =>
  crypto.createHmac('sha256', JWT_SECRET).update(`unsubscribe:${String(email).toLowerCase()}`).digest('hex').slice(0, 32);

export const unsubscribeUrl = (req, email) =>
  `${apiUrl(req)}/unsubscribe?email=${encodeURIComponent(email)}&token=${unsubscribeToken(email)}`;

// ── Newsletter email ──────────────────────────────────────────────────────

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Plain text with blank lines between paragraphs; "## " headings and "- " bullet lines are supported
const contentToHtml = (text) =>
  String(text || '')
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      if (/^#{1,3}\s/.test(block)) return `<h2 style="margin:28px 0 8px;font-size:18px;line-height:1.35;color:#0B1437">${esc(block.replace(/^#{1,3}\s+/, ''))}</h2>`;
      const lines = block.split('\n');
      if (lines.every((l) => /^\s*[-*•]\s+/.test(l))) {
        return `<ul style="margin:0 0 16px;padding-left:20px">${lines.map((l) => `<li style="margin:0 0 6px">${esc(l.replace(/^\s*[-*•]\s+/, ''))}</li>`).join('')}</ul>`;
      }
      return `<p style="margin:0 0 16px">${lines.map(esc).join('<br>')}</p>`;
    })
    .join('\n');

export const renderNewsletter = ({ edition, unsubscribe, pixel }) => {
  const site = siteUrl();
  const readOnline = edition.url && edition.url !== '#' ? edition.url : `${site}/newsletters/archive`;
  const d = edition.date ? new Date(`${String(edition.date).slice(0, 10)}T00:00:00Z`) : null;
  const niceDate = d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : edition.date || '';
  const heading = `${edition.edition ? `Issue #${edition.edition} · ` : ''}${niceDate}`;
  const html = `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(edition.title)}</title></head>
<body style="margin:0;padding:0;background:#f3f5f9;font-family:Arial,Helvetica,sans-serif;color:#1f2937">
  <div style="display:none;max-height:0;overflow:hidden">${esc(edition.description || '')}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f5f9;padding:24px 12px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden">
        <tr><td style="background:#0B1437;padding:22px 28px">
          <p style="margin:0;color:#D4A017;font-size:12px;letter-spacing:2px;text-transform:uppercase;font-weight:bold">Africa Web3 Institute</p>
          <p style="margin:6px 0 0;color:#cbd5e1;font-size:13px">${esc(heading)}</p>
        </td></tr>
        <tr><td style="padding:28px 28px 8px">
          <h1 style="margin:0 0 12px;font-size:24px;line-height:1.3;color:#0B1437">${esc(edition.title)}</h1>
          ${edition.description ? `<p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#4b5563">${esc(edition.description)}</p>` : ''}
          <div style="font-size:15px;line-height:1.65;color:#1f2937">${contentToHtml(edition.content)}</div>
          <p style="margin:24px 0 28px"><a href="${esc(readOnline)}" style="display:inline-block;background:#D4A017;color:#0B1437;text-decoration:none;font-weight:bold;padding:12px 20px;border-radius:8px">Read on the website</a></p>
        </td></tr>
        <tr><td style="padding:18px 28px;background:#f8fafc;border-top:1px solid #e5e7eb;font-size:12px;line-height:1.6;color:#6b7280">
          You're receiving this because you subscribed to the Africa Web3 Institute newsletter at <a href="${esc(site)}" style="color:#6b7280">${esc(site.replace(/^https?:\/\//, ''))}</a>.
          Questions? Reply to this email or write to <a href="mailto:${MAIN_EMAIL}" style="color:#6b7280">${MAIN_EMAIL}</a>.<br>
          <a href="${esc(unsubscribe)}" style="color:#6b7280">Unsubscribe</a>
        </td></tr>
      </table>
    </td></tr>
  </table>
  ${pixel ? `<img src="${esc(pixel)}" width="1" height="1" alt="" style="display:block;border:0">` : ''}
</body></html>`;
  const text = [
    `Africa Web3 Institute — ${heading}`,
    '',
    edition.title,
    edition.description || '',
    '',
    String(edition.content || '').replace(/^#{1,3}\s+/gm, ''),
    '',
    `Read on the website: ${readOnline}`,
    '',
    `Unsubscribe: ${unsubscribe}`,
  ].join('\n');
  return { html, text };
};
