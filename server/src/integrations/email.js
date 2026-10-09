import nodemailer from 'nodemailer';
import { config } from '../config.js';
import { log } from '../lib/logger.js';

// البريد الإلكتروني عبر SMTP (أي مزود: Amazon SES، Zoho، Google Workspace، Mailgun...).
// الإعدادات من متغيرات البيئة فقط. في التطوير بدون SMTP تُطبع الرسائل في نافذة الخادم.

export function emailStatus() {
  if (config.smtp.host) return { configured: true, mode: 'smtp', host: config.smtp.host, from: config.smtp.from };
  if (config.isTest) return { configured: true, mode: 'test' };
  if (config.devMailLog) return { configured: true, mode: 'dev-log' };
  return { configured: false, mode: 'none' };
}

export function emailConfigured() {
  return emailStatus().configured;
}

let transport = null;
function getTransport() {
  if (!config.smtp.host) return null;
  if (!transport) {
    transport = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
      requireTLS: !config.smtp.secure,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
  }
  return transport;
}

export async function verifySmtp() {
  const t = getTransport();
  if (!t) return { ok: false, error: 'not_configured' };
  try {
    await t.verify();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.code || 'smtp_failed' };
  }
}

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
}

function layout(title, bodyHtml) {
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;background:#f5f7f3;font-family:Tahoma,Arial,sans-serif;color:#1e2945">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:560px;background:#fff;border-radius:18px;overflow:hidden;border:1px solid #ebe5d8" cellpadding="0" cellspacing="0">
<tr><td style="background:#0f5c55;color:#fff;padding:20px 28px;font-size:22px;font-weight:bold">صلّح <span style="color:#f2b35e">●</span></td></tr>
<tr><td style="padding:28px;font-size:15px;line-height:1.9;text-align:right">${bodyHtml}</td></tr>
<tr><td style="padding:16px 28px;background:#fbf9f4;color:#64748b;font-size:12px;text-align:right">
هذه رسالة آلية من منصة صلّح. إذا لم تطلب هذا الإجراء يمكنك تجاهل الرسالة بأمان، ولن يطلب منك فريق صلّح أي رمز أبدًا.</td></tr>
</table></td></tr></table></body></html>`;
}

function button(href, label) {
  return `<p style="margin:24px 0"><a href="${escapeHtml(href)}" style="background:#0f5c55;color:#fff;text-decoration:none;padding:12px 24px;border-radius:12px;display:inline-block;font-weight:bold">${escapeHtml(label)}</a></p>
<p style="color:#64748b;font-size:13px">إذا لم يعمل الزر، انسخ هذا الرابط في المتصفح:<br><span dir="ltr" style="word-break:break-all">${escapeHtml(href)}</span></p>`;
}

function codeBox(code) {
  return `<p style="margin:20px 0;text-align:center"><span dir="ltr" style="display:inline-block;background:#eef8f5;border:2px dashed #2f9e8f;color:#0f4d47;font-size:32px;font-weight:bold;letter-spacing:8px;padding:12px 24px;border-radius:14px;font-family:Consolas,monospace">${escapeHtml(code)}</span></p>`;
}

// في بيئة الاختبارات فقط: تُحفظ الرسائل في الذاكرة حتى تقرأها الاختبارات الآلية
export const testOutbox = [];

/** يرسل الرسالة فعليًا. يعيد { delivered, error } */
export async function sendMail({ to, subject, html, text }) {
  if (config.isTest) {
    testOutbox.push({ to, subject, text });
    return { delivered: true };
  }
  const t = getTransport();
  if (!t) {
    if (config.devMailLog) {
      log.info(`[dev-mail] to=${to} subject="${subject}"\n${text}\n`);
      return { delivered: true, dev: true };
    }
    log.warn('email not sent: SMTP is not configured', { subject });
    return { delivered: false, error: 'email_not_configured' };
  }
  try {
    await t.sendMail({ from: config.smtp.from, to, subject, html, text });
    return { delivered: true };
  } catch (err) {
    log.error('email send failed', { code: err.code, message: err.message });
    return { delivered: false, error: 'email_send_failed' };
  }
}

// ——— القوالب ———
export const emails = {
  verifyCode(name, code, link) {
    return {
      subject: `${code} هو رمز تأكيد بريدك في صلّح`,
      html: layout(
        'تأكيد البريد',
        `<p>مرحبًا ${escapeHtml(name)}،</p><p>شكرًا لتسجيلك في صلّح. أدخل هذا الرمز في صفحة التأكيد (صالح لمدة 30 دقيقة):</p>${codeBox(code)}<p>أو أكّد مباشرة بالضغط على الزر:</p>${button(link, 'تأكيد البريد')}`
      ),
      text: `مرحبًا ${name}، رمز تأكيد بريدك في صلّح هو: ${code} (صالح 30 دقيقة). أو أكّد عبر الرابط: ${link}`,
    };
  },
  resetPassword(name, link) {
    return {
      subject: 'استعادة كلمة المرور — صلّح',
      html: layout('استعادة كلمة المرور', `<p>مرحبًا ${escapeHtml(name)}،</p><p>وصلنا طلب لإعادة تعيين كلمة المرور. الرابط صالح لمدة 30 دقيقة ويُستخدم مرة واحدة فقط.</p>${button(link, 'تعيين كلمة مرور جديدة')}`),
      text: `مرحبًا ${name}، لتعيين كلمة مرور جديدة: ${link} (صالح 30 دقيقة)`,
    };
  },
  passwordChanged(name) {
    return {
      subject: 'تم تغيير كلمة المرور — صلّح',
      html: layout('تغيير كلمة المرور', `<p>مرحبًا ${escapeHtml(name)}،</p><p>تم تغيير كلمة مرور حسابك وتسجيل الخروج من جميع الأجهزة. إذا لم تقم بذلك، تواصل معنا فورًا.</p>`),
      text: `مرحبًا ${name}، تم تغيير كلمة مرور حسابك. إذا لم تقم بذلك تواصل معنا فورًا.`,
    };
  },
  notification(name, message, link) {
    return {
      subject: `صلّح — ${message}`,
      html: layout('إشعار', `<p>مرحبًا ${escapeHtml(name)}،</p><p>${escapeHtml(message)}</p>${link ? button(link, 'عرض التفاصيل') : ''}`),
      text: `مرحبًا ${name}، ${message} ${link || ''}`,
    };
  },
  adminLogin(name, { ip, device, time }) {
    return {
      subject: 'تنبيه أمني: تسجيل دخول إلى لوحة إدارة صلّح',
      html: layout(
        'تسجيل دخول',
        `<p>مرحبًا ${escapeHtml(name)}،</p><p>تم تسجيل الدخول إلى حساب الإدارة الآن.</p>
<p style="background:#f8f6f0;border-radius:12px;padding:12px 16px;font-size:14px">الوقت: <span dir="ltr">${escapeHtml(time)}</span><br>عنوان IP: <span dir="ltr">${escapeHtml(ip)}</span><br>الجهاز: <span dir="ltr">${escapeHtml(device)}</span></p>
<p><strong>إذا لم تكن أنت:</strong> غيّر كلمة المرور فورًا من صفحة الأمان، واضغط "الخروج من كل الأجهزة".</p>`
      ),
      text: `تم تسجيل الدخول إلى حساب الإدارة. الوقت: ${time} — IP: ${ip} — الجهاز: ${device}. إذا لم تكن أنت غيّر كلمة المرور فورًا.`,
    };
  },
  registrationAttempt(name, loginLink, resetLink) {
    return {
      subject: 'محاولة تسجيل ببريدك في صلّح',
      html: layout(
        'محاولة تسجيل',
        `<p>مرحبًا ${escapeHtml(name)}،</p><p>حاول أحدهم إنشاء حساب جديد في صلّح باستخدام بريدك، لكن لديك حساب بالفعل.</p>${button(loginLink, 'تسجيل الدخول')}<p>نسيت كلمة المرور؟ <a href="${escapeHtml(resetLink)}">استعدها من هنا</a>. إذا لم تكن أنت فتجاهل هذه الرسالة.</p>`
      ),
      text: `مرحبًا ${name}، حاول أحدهم التسجيل في صلّح ببريدك ولديك حساب بالفعل. للدخول: ${loginLink} — لاستعادة كلمة المرور: ${resetLink}`,
    };
  },
  test(name) {
    return {
      subject: 'رسالة تجريبية من صلّح ✓',
      html: layout('رسالة تجريبية', `<p>مرحبًا ${escapeHtml(name)}،</p><p>ممتاز! إعدادات البريد في صلّح تعمل بشكل صحيح.</p>`),
      text: `مرحبًا ${name}، إعدادات البريد في صلّح تعمل بشكل صحيح.`,
    };
  },
};
