import nodemailer from 'nodemailer';
import { config } from '../config.js';
import { log } from '../lib/logger.js';
import { escapeHtml } from '../lib/text.js';
import { siteSetting } from '../services/settings.js';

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

// pool: إشعارات كثيرة بنفس اللحظة (حملة شركة لألفين عميل) تمر على 3 اتصالات بالدور،
// بدل اتصال SMTP لكل رسالة — المزود يرفض الاتصالات الكثيرة وتضيع الرسايل
export const smtpOptions = () => ({
  pool: true,
  maxConnections: 3,
  host: config.smtp.host,
  port: config.smtp.port,
  secure: config.smtp.secure,
  auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
  requireTLS: !config.smtp.secure,
  connectionTimeout: 10_000,
  greetingTimeout: 10_000,
  socketTimeout: 20_000,
});

let transport = null;
function getTransport() {
  if (!config.smtp.host) return null;
  if (!transport) transport = nodemailer.createTransport(smtpOptions());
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

// ألوان رسمية هادئة (نفس هوية الموقع الافتراضية)
const MAIL = { brand: '#08753a', ink: '#1f2a24', muted: '#5f6b62', line: '#e3eae6', soft: '#f3fcf5', mint: '#12a150', sun: '#ffc53d' };

// قالب الرسائل: فاتح ونضيف بهوية فزعة الجديدة — الشعار فوق، بطاقة بزوايا دائرية، وزر نعناعي
function layout(title, bodyHtml, lang = 'ar') {
  const en = lang === 'en';
  const align = en ? 'left' : 'right';
  const logo = config.appUrl ? `<img src="${escapeHtml(config.appUrl)}/brand/email-logo.png" alt="${en ? 'Fazaa' : 'فزعة'}" height="40" style="display:block;height:40px;border:0">` : '<span style="font-size:24px;font-weight:bold">فزعة ⚡</span>';
  return `<!doctype html><html lang="${en ? 'en' : 'ar'}" dir="${en ? 'ltr' : 'rtl'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;background:${MAIL.soft};font-family:Tahoma,Arial,sans-serif;color:${MAIL.ink}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 14px">
<table role="presentation" width="100%" style="max-width:560px" cellpadding="0" cellspacing="0">
<tr><td align="${align}" style="padding:4px 8px 18px">${logo}</td></tr>
<tr><td style="background:#ffffff;border-radius:24px;border:1px solid ${MAIL.line};overflow:hidden">
<div style="height:6px;background:${MAIL.mint};background-image:linear-gradient(90deg,${MAIL.mint},#6fdc97 60%,${MAIL.sun})"></div>
<div style="padding:28px;font-size:15px;line-height:1.9;text-align:${align}">${bodyHtml}</div>
</td></tr>
<tr><td style="padding:16px 12px;color:${MAIL.muted};font-size:12px;line-height:1.8;text-align:${align}">
${en ? 'This is an automatic message from Fazaa. If you didn’t request this, just ignore it — the Fazaa team will never ask you for a code.' : 'هذي رسالة تلقائية من منصة فزعة. إذا مو أنت اللي طلبت هذا الإجراء تجاهل الرسالة عادي، وفريق فزعة عمره ما بيطلب منك أي رمز.'}</td></tr>
</table></td></tr></table></body></html>`;
}

function button(href, label, lang = 'ar') {
  return `<p style="margin:24px 0"><a href="${escapeHtml(href)}" style="background:${MAIL.brand};color:#fff;text-decoration:none;padding:13px 28px;border-radius:999px;display:inline-block;font-weight:bold">${escapeHtml(label)}</a></p>
<p style="color:${MAIL.muted};font-size:13px">${lang === 'en' ? 'If the button doesn’t work, copy this link into your browser:' : 'إذا الزر ما اشتغل، انسخ هذا الرابط في المتصفح:'}<br><span dir="ltr" style="word-break:break-all">${escapeHtml(href)}</span></p>`;
}

function codeBox(code) {
  return `<p style="margin:20px 0;text-align:center"><span dir="ltr" style="display:inline-block;background:${MAIL.soft};border:1px solid ${MAIL.line};color:${MAIL.ink};font-size:30px;font-weight:bold;letter-spacing:8px;padding:12px 24px;border-radius:16px;font-family:Consolas,monospace">${escapeHtml(code)}</span></p>`;
}

// في بيئة الاختبارات فقط: تُحفظ الرسائل في الذاكرة حتى تقرأها الاختبارات الآلية
export const testOutbox = [];

/** اسم المرسل = اسم المنصة الحالي من لوحة الإدارة، والعنوان من SMTP_FROM (أو SMTP_USER) */
async function fromHeader() {
  const raw = String(config.smtp.from || config.smtp.user || '');
  const angled = raw.match(/<([^<>\s]+@[^<>\s]+)>/);
  const bare = raw.match(/[^<>\s"]+@[^<>\s"]+/);
  const address = angled ? angled[1] : bare ? bare[0] : '';
  try {
    const branding = await siteSetting('branding');
    if (branding?.nameAr && address) return { name: branding.nameAr, address };
  } catch (err) {
    log.warn('email: could not read the platform name for the sender', { message: err.message });
  }
  return raw;
}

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
    await t.sendMail({ from: await fromHeader(), to, subject, html, text });
    return { delivered: true };
  } catch (err) {
    log.error('email send failed', { code: err.code, message: err.message });
    return { delivered: false, error: 'email_send_failed' };
  }
}

// ——— القوالب ———
const stat = (value, label) =>
  `<td align="center" style="padding:6px"><div style="background:${MAIL.soft};border-radius:18px;padding:14px 6px"><div style="font-size:24px;font-weight:bold;color:${MAIL.ink}">${escapeHtml(String(value ?? '—'))}</div><div style="font-size:12px;color:${MAIL.muted}">${escapeHtml(label)}</div></div></td>`;

export const emails = {
  weeklyReport(name, company, s, tip, link) {
    return {
      subject: `تقرير أسبوعك في فزعة — ${company}`,
      html: layout(
        'تقرير الأسبوع',
        `<p>هلا ${escapeHtml(name)}،</p><p>هذا ملخص أسبوع <b>${escapeHtml(company)}</b> في فزعة:</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${stat(s.views, 'زيارة لصفحتك')}${stat(s.contacts, 'اتصال وواتساب')}${stat(s.newRequests, 'طلب جديد')}</tr>
<tr>${stat(s.completed, 'طلب مكتمل')}${stat(s.saves, 'حفظ لشركتك')}${stat(s.rating ?? '—', 'تقييمك')}</tr></table>
<p style="margin-top:18px;background:#fff8e1;border-radius:16px;padding:12px 16px">💡 ${escapeHtml(tip)}</p>${button(link, 'افتح لوحة شركتك')}
<p style="color:${MAIL.muted};font-size:12px">تقدر توقف التقرير الأسبوعي من بيانات الشركة في لوحتك.</p>`
      ),
      text: `هلا ${name}، ملخص أسبوع ${company}: ${s.views} زيارة، ${s.contacts} اتصال، ${s.newRequests} طلب جديد، ${s.completed} مكتمل. نصيحة: ${tip} — ${link}`,
    };
  },
  verifyCode(name, code, link) {
    return {
      subject: `${code} هو رمز تأكيد بريدك في فزعة`,
      html: layout(
        'تأكيد الإيميل',
        `<p>هلا ${escapeHtml(name)}،</p><p>شكرًا إنك سجّلت في فزعة. أدخل هذا الرمز في صفحة التأكيد (صالح 30 دقيقة):</p>${codeBox(code)}<p>أو أكّد على طول من الزر:</p>${button(link, 'أكّد إيميلك')}`
      ),
      text: `هلا ${name}، رمز تأكيد إيميلك في فزعة: ${code} (صالح 30 دقيقة). أو أكّد من الرابط: ${link}`,
    };
  },
  resetPassword(name, link) {
    return {
      subject: 'استعادة كلمة المرور — فزعة',
      html: layout('استعادة كلمة المرور', `<p>هلا ${escapeHtml(name)}،</p><p>وصلنا طلب تغيير كلمة المرور. الرابط صالح 30 دقيقة ويشتغل مرة وحدة بس.</p>${button(link, 'عيّن كلمة مرور جديدة')}`),
      text: `هلا ${name}، عشان تعيّن كلمة مرور جديدة: ${link} (صالح 30 دقيقة)`,
    };
  },
  passwordChanged(name) {
    return {
      subject: 'تم تغيير كلمة المرور — فزعة',
      html: layout('تغيير كلمة المرور', `<p>هلا ${escapeHtml(name)}،</p><p>تغيّرت كلمة مرور حسابك وطلّعناك من كل الأجهزة. إذا مو أنت اللي غيّرتها، كلّمنا على طول.</p>`),
      text: `هلا ${name}، تغيّرت كلمة مرور حسابك. إذا مو أنت اللي غيّرتها كلّمنا على طول.`,
    };
  },
  notification(name, message, link) {
    return {
      subject: `فزعة — ${message}`,
      html: layout('إشعار', `<p>هلا ${escapeHtml(name)}،</p><p>${escapeHtml(message)}</p>${link ? button(link, 'شوف التفاصيل') : ''}`),
      text: `هلا ${name}، ${message} ${link || ''}`,
    };
  },
  adminLogin(name, { ip, device, time }) {
    return {
      subject: 'تنبيه أمني: تسجيل دخول إلى لوحة إدارة فزعة',
      html: layout(
        'تسجيل دخول',
        `<p>هلا ${escapeHtml(name)}،</p><p>فيه تسجيل دخول لحساب الإدارة الحين.</p>
<p style="background:#f8f6f0;border-radius:12px;padding:12px 16px;font-size:14px">الوقت: <span dir="ltr">${escapeHtml(time)}</span><br>عنوان IP: <span dir="ltr">${escapeHtml(ip)}</span><br>الجهاز: <span dir="ltr">${escapeHtml(device)}</span></p>
<p><strong>إذا مو أنت:</strong> غيّر كلمة المرور على طول من صفحة الأمان، واضغط "اطلع من كل الأجهزة".</p>`
      ),
      text: `فيه تسجيل دخول لحساب الإدارة. الوقت: ${time} — IP: ${ip} — الجهاز: ${device}. إذا مو أنت غيّر كلمة المرور على طول.`,
    };
  },
  registrationAttempt(name, loginLink, resetLink) {
    return {
      subject: 'فيه أحد حاول يسجّل بإيميلك في فزعة',
      html: layout(
        'محاولة تسجيل',
        `<p>هلا ${escapeHtml(name)}،</p><p>فيه أحد حاول يسوي حساب جديد في فزعة بإيميلك، بس عندك حساب من قبل.</p>${button(loginLink, 'سجّل دخولك')}<p>نسيت كلمة المرور؟ <a href="${escapeHtml(resetLink)}">رجّعها من هنا</a>. إذا مو أنت تجاهل هذي الرسالة.</p>`
      ),
      text: `هلا ${name}، فيه أحد حاول يسجّل في فزعة بإيميلك وعندك حساب من قبل. للدخول: ${loginLink} — لاستعادة كلمة المرور: ${resetLink}`,
    };
  },
  loginCode(name, code) {
    return {
      subject: `${code} هو رمز الدخول إلى حسابك في فزعة`,
      html: layout(
        'رمز الدخول',
        `<p>هلا ${escapeHtml(name)}،</p><p>انكتبت كلمة المرور الصحيحة لحسابك الحين. عشان تكمّل الدخول أدخل هذا الرمز (صالح 10 دقايق ومرة وحدة):</p>${codeBox(code)}<p><strong>إذا مو أنت:</strong> لا تعطي الرمز لأحد، وغيّر كلمة المرور على طول.</p>`
      ),
      text: `هلا ${name}، رمز الدخول لحسابك في فزعة: ${code} (صالح 10 دقايق). إذا مو أنت غيّر كلمة المرور على طول.`,
    };
  },
  stepUpCode(name, code) {
    return {
      subject: `${code} هو رمز تأكيد عملية حساسة في فزعة`,
      html: layout(
        'تأكيد عملية',
        `<p>هلا ${escapeHtml(name)}،</p><p>انطلب تأكيد هويتك عشان عملية حساسة (مثل استرداد مبلغ أو تحويل مستحقات). أدخل هذا الرمز (صالح 10 دقايق ومرة وحدة):</p>${codeBox(code)}<p><strong>إذا مو أنت:</strong> لا تعطي الرمز لأحد، وغيّر كلمة المرور على طول واضغط "اطلع من كل الأجهزة".</p>`
      ),
      text: `هلا ${name}، رمز تأكيد العملية الحساسة في فزعة: ${code} (صالح 10 دقايق). إذا مو أنت غيّر كلمة المرور على طول.`,
    };
  },
  newDeviceLogin(name, { ip, device, time }) {
    return {
      subject: 'تنبيه أمني: تسجيل دخول من جهاز جديد — فزعة',
      html: layout(
        'جهاز جديد',
        `<p>هلا ${escapeHtml(name)}،</p><p>فيه تسجيل دخول لحسابك من جهاز ما شفناه قبل.</p>
<p style="background:#f8f6f0;border-radius:12px;padding:12px 16px;font-size:14px">الوقت: <span dir="ltr">${escapeHtml(time)}</span><br>عنوان IP: <span dir="ltr">${escapeHtml(ip)}</span><br>الجهاز: <span dir="ltr">${escapeHtml(device)}</span></p>
<p><strong>إذا مو أنت:</strong> غيّر كلمة المرور على طول من صفحة الأمان، واضغط "اطلع من كل الأجهزة".</p>`
      ),
      text: `فيه تسجيل دخول لحسابك في فزعة من جهاز جديد. الوقت: ${time} — IP: ${ip} — الجهاز: ${device}. إذا مو أنت غيّر كلمة المرور على طول.`,
    };
  },
  supportReply({ name, subject, body, link }) {
    return {
      subject: `رد دعم فزعة: ${subject}`,
      html: layout(
        'رد من الدعم',
        `<p>هلا ${escapeHtml(name)}،</p><p>رد فريق فزعة على رسالتك <strong>«${escapeHtml(subject)}»</strong>:</p>
<p style="background:#f8f6f0;border-radius:12px;padding:12px 16px;white-space:pre-line">${escapeHtml(body)}</p>${button(link, 'شوف المحادثة')}`
      ),
      text: `رد فريق فزعة على رسالتك «${subject}»:\n\n${body}\n\n${link}`,
    };
  },
  giftCard({ from, to, amount, code, message, link }) {
    return {
      subject: `${from} أهداك رصيد ${amount} ريال في فزعة 🎁`,
      html: layout(
        'وصلتك هدية',
        `<p>هلا ${escapeHtml(to)}،</p><p><strong>${escapeHtml(from)}</strong> أهداك رصيد <strong>${amount} ريال</strong> تستخدمه في أي خدمة عن طريق فزعة (صيانة، تنظيف، سيارات...).</p>
${message ? `<p style="background:#f8f6f0;border-radius:12px;padding:12px 16px">${escapeHtml(message)}</p>` : ''}
<p>الكود: <strong dir="ltr" style="font-size:18px;letter-spacing:2px">${escapeHtml(code)}</strong></p>${button(link, 'استخدم الهدية')}<p style="font-size:13px;color:#667">صالحة سنة من اليوم.</p>`
      ),
      text: `${from} أهداك رصيد ${amount} ريال في فزعة. الكود: ${code} — استخدمه من: ${link}`,
    };
  },
  teamInvite(name, company, link) {
    return {
      subject: `${company} أضافتك لفريقها في فزعة`,
      html: layout(
        'دعوة للفريق',
        `<p>هلا ${escapeHtml(name)}،</p><p><strong>${escapeHtml(company)}</strong> أضافتك كفني في حسابها على فزعة. من حسابك تشوف الطلبات اللي تنوزّع عليك، وتبلّغ العميل إنك في الطريق، وتراسله من داخل الطلب.</p>
<p>اضغط الزر وحط كلمة مرور لحسابك (الرابط صالح 7 أيام):</p>${button(link, 'فعّل حسابي')}`
      ),
      text: `هلا ${name}، ${company} أضافتك كفني في فزعة. فعّل حسابك وحط كلمة مرور من هذا الرابط (صالح 7 أيام): ${link}`,
    };
  },
  test(name) {
    return {
      subject: 'رسالة تجريبية من فزعة',
      html: layout('رسالة تجريبية', `<p>هلا ${escapeHtml(name)}،</p><p>كفو! إعدادات الإيميل في فزعة شغّالة صح.</p>`),
      text: `هلا ${name}، إعدادات الإيميل في فزعة شغّالة صح.`,
    };
  },
};

// ——— نفس الرسايل المهمة بالإنجليزي (لمن اختار English في الموقع) ———
const securityBox = (ip, device, time) =>
  `<p style="background:#f8f6f0;border-radius:12px;padding:12px 16px;font-size:14px">Time: ${escapeHtml(time)}<br>IP address: ${escapeHtml(ip)}<br>Device: ${escapeHtml(device)}</p>`;
const EN = {
  verifyCode(name, code, link) {
    return {
      subject: `${code} is your Fazaa email confirmation code`,
      html: layout('Confirm your email', `<p>Hi ${escapeHtml(name)},</p><p>Thanks for joining Fazaa. Enter this code on the confirmation page (valid for 30 minutes):</p>${codeBox(code)}<p>Or confirm right away with the button:</p>${button(link, 'Confirm your email', 'en')}`, 'en'),
      text: `Hi ${name}, your Fazaa confirmation code is ${code} (valid for 30 minutes). Or confirm here: ${link}`,
    };
  },
  resetPassword(name, link) {
    return {
      subject: 'Reset your password — Fazaa',
      html: layout('Reset your password', `<p>Hi ${escapeHtml(name)},</p><p>We got a request to change your password. The link is valid for 30 minutes and works once.</p>${button(link, 'Set a new password', 'en')}`, 'en'),
      text: `Hi ${name}, set a new password here: ${link} (valid for 30 minutes)`,
    };
  },
  passwordChanged(name) {
    return {
      subject: 'Your password was changed — Fazaa',
      html: layout('Password changed', `<p>Hi ${escapeHtml(name)},</p><p>Your password was changed and we signed you out of all devices. If this wasn’t you, contact us right away.</p>`, 'en'),
      text: `Hi ${name}, your password was changed. If this wasn’t you, contact us right away.`,
    };
  },
  notification(name, message, link) {
    return {
      subject: `Fazaa — ${message}`,
      html: layout('Notification', `<p>Hi ${escapeHtml(name)},</p><p>${escapeHtml(message)}</p>${link ? button(link, 'View details', 'en') : ''}`, 'en'),
      text: `Hi ${name}, ${message} ${link || ''}`,
    };
  },
  loginCode(name, code) {
    return {
      subject: `${code} is your Fazaa sign-in code`,
      html: layout('Sign-in code', `<p>Hi ${escapeHtml(name)},</p><p>Your correct password was just entered. To finish signing in, enter this code (valid for 10 minutes, once):</p>${codeBox(code)}<p><strong>If this wasn’t you:</strong> don’t share the code with anyone and change your password now.</p>`, 'en'),
      text: `Hi ${name}, your Fazaa sign-in code is ${code} (valid for 10 minutes). If this wasn’t you, change your password now.`,
    };
  },
  stepUpCode(name, code) {
    return {
      subject: `${code} is your Fazaa confirmation code`,
      html: layout('Confirm an action', `<p>Hi ${escapeHtml(name)},</p><p>We need to confirm it’s you for a sensitive action. Enter this code (valid for 10 minutes, once):</p>${codeBox(code)}<p><strong>If this wasn’t you:</strong> don’t share the code, change your password and sign out of all devices.</p>`, 'en'),
      text: `Hi ${name}, your Fazaa confirmation code is ${code} (valid for 10 minutes). If this wasn’t you, change your password now.`,
    };
  },
  newDeviceLogin(name, { ip, device, time }) {
    return {
      subject: 'Security alert: sign-in from a new device — Fazaa',
      html: layout('New device', `<p>Hi ${escapeHtml(name)},</p><p>Your account was signed in from a device we haven’t seen before.</p>${securityBox(ip, device, time)}<p><strong>If this wasn’t you:</strong> change your password from the Security page and tap “Sign out of all devices”.</p>`, 'en'),
      text: `New sign-in to your Fazaa account. Time: ${time} — IP: ${ip} — Device: ${device}. If this wasn’t you, change your password now.`,
    };
  },
};

/** قوالب البريد بلغة المستخدم (الرسايل المهمة لها نسخة إنجليزية، والباقي بالعربي) */
export const emailsFor = (locale) => (locale === 'en' || locale === 'ur' ? { ...emails, ...EN } : emails);

// ——— التقرير الأسبوعي لصاحب الموقع ———
emails.adminWeekly = (name, s, link) => {
  const sar = (h) => `${Math.round(Number(h || 0) / 100).toLocaleString('en')} ريال`;
  const trend = (a, b) => (b ? ` <span style="color:${a >= b ? MAIL.brand : '#c0392b'}">(${a >= b ? '▲' : '▼'} من ${b})</span>` : '');
  const row = (label, value) => `<tr><td style="padding:6px 0;color:${MAIL.muted}">${label}</td><td style="padding:6px 0;font-weight:bold;text-align:left">${value}</td></tr>`;
  const steps = { visit: 'زيارات', search: 'بحث', company_view: 'فتحوا صفحة شركة', request_form: 'فتحوا نموذج الطلب', request_sent: 'أرسلوا طلب' };
  const n = s.now;
  const b = s.before;
  const todo = [
    s.todo.payouts ? `💸 ${s.todo.payouts} مستحق جاهز للتحويل (${sar(s.todo.payouts_amount)})` : null,
    s.todo.issues ? `⚠️ ${s.todo.issues} مشكلة دفع تحتاج قرارك` : null,
    s.todo.reports ? `🚩 ${s.todo.reports} بلاغ مفتوح` : null,
    s.todo.errors ? `🐞 ${s.todo.errors} خطأ في الموقع ما انحل` : null,
  ].filter(Boolean);
  const html = layout(
    'تقرير الأسبوع',
    `<p>هلا ${escapeHtml(name)}، هذا ملخص أسبوعك في فزعة:</p>
<table role="presentation" width="100%" style="font-size:15px">
${row('عملاء جدد', n.customers + trend(n.customers, b.customers))}
${row('شركات جديدة توثّقت', n.companies + trend(n.companies, b.companies))}
${row('طلبات جديدة', n.requests + trend(n.requests, b.requests))}
${row('طلبات خلصت', n.completed + trend(n.completed, b.completed))}
${row('مدفوع عن طريق فزعة', sar(n.paid))}
${row('عمولة فزعة', sar(n.commission))}
</table>
<p style="margin-top:18px;font-weight:bold">وين يوقف الناس (آخر 7 أيام):</p>
<p style="font-size:14px">${s.funnel.map((f) => `${steps[f.step]}: <b>${f.count}</b>${f.fromPrev != null ? ` (${f.fromPrev}%)` : ''}`).join(' ← ')}</p>
${todo.length ? `<p style="margin-top:18px;font-weight:bold">يحتاجك:</p><p>${todo.join('<br>')}</p>` : '<p style="margin-top:18px">ما فيه شي يحتاجك هالأسبوع 👌</p>'}
${button(link, 'افتح لوحة الإدارة')}`
  );
  return { subject: `تقرير أسبوعك في فزعة — ${n.requests} طلب جديد`, html, text: `ملخص الأسبوع: ${n.requests} طلب جديد، ${n.completed} خلص، ${n.customers} عميل جديد. ${link}` };
};

emails.customerMonthly = ({ name, month, completed, spent, saved, points, wallet, assets, link, homeLink, profileLink }) => {
  const row = (label, value) => `<tr><td style="padding:6px 0;color:${MAIL.muted}">${label}</td><td style="padding:6px 0;font-weight:bold;text-align:left">${value}</td></tr>`;
  const sar = (n) => `${Math.round(Number(n || 0)).toLocaleString('en')} ريال`;
  const html = layout(
    'شهرك في فزعة',
    `<p>هلا ${escapeHtml(name.split(' ')[0])}، هذا ملخص شهر <span dir="ltr">${month}</span>:</p>
<table role="presentation" width="100%" style="font-size:15px">
${row('خدمات خلصت', completed)}
${completed ? row('قيمتها', sar(spent)) : ''}
${saved > 0 ? row('وفّرت (خصومات ونقاط)', sar(saved)) : ''}
${row('نقاطك', `${points} نقطة`)}
${wallet > 0 ? row('رصيدك', sar(wallet)) : ''}
</table>
${assets.length ? `<p style="margin-top:18px;font-weight:bold">صيانات قرّب موعدها:</p><p>${assets.map((a) => `• ${escapeHtml(a.label)} — ${a.dueInDays <= 0 ? 'موعدها جا' : `بعد ${a.dueInDays} يوم`}`).join('<br>')}</p>${button(homeLink, 'اطلبها من «بيتي»')}` : button(link, 'افتح حسابي')}
<p style="font-size:12px;color:${MAIL.muted};margin-top:18px">ما تبي هالتقرير؟ توقفه من <a href="${profileLink}">ملفك</a>.</p>`
  );
  return { subject: `شهرك في فزعة${completed ? ` — ${completed} خدمة خلصت` : ''}`, html, text: `ملخص شهرك في فزعة: ${completed} خدمة خلصت، نقاطك ${points}. ${link}` };
};
