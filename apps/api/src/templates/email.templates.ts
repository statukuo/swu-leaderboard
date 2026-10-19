import type { Email } from '../services/mailer.service.js';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function layout(title: string, body: string, link: string, linkLabel: string): string {
  return `<!doctype html>
<html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#14161d">
  <h1 style="font-size:20px">${title}</h1>
  ${body}
  <p><a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 16px;background:#f5c518;color:#14161d;border-radius:8px;text-decoration:none;font-weight:600">${linkLabel}</a></p>
  <p style="font-size:12px;color:#666">If the button does not work, open this link: ${escapeHtml(link)}</p>
</body></html>`;
}

export function verificationEmail(to: string, displayName: string, link: string): Email {
  const name = escapeHtml(displayName);
  return {
    to,
    subject: 'Confirm your email for SWU Leaderboard',
    text: `Hi ${displayName},\n\nConfirm your email address by opening this link (valid for 24 hours):\n${link}\n\nIf you did not create an account, ignore this email.`,
    html: layout(
      'Confirm your email',
      `<p>Hi ${name},</p><p>Confirm your email address to continue. The link is valid for 24 hours.</p><p>If you did not create an account, ignore this email.</p>`,
      link,
      'Confirm email',
    ),
  };
}

export function approvedEmail(to: string, displayName: string, link: string): Email {
  const name = escapeHtml(displayName);
  return {
    to,
    subject: 'Your SWU Leaderboard account was approved',
    text: `Hi ${displayName},\n\nAn admin approved your account. You can now log in:\n${link}`,
    html: layout(
      'Your account was approved',
      `<p>Hi ${name},</p><p>An admin approved your account. You can now log in.</p>`,
      link,
      'Log in',
    ),
  };
}
