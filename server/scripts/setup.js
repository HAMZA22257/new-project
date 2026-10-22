// معالج إعداد فزعة على هذا الجهاز (يُشغّل بدبل كليك على SETUP-SALLAH.bat):
//   1) البريد الإلكتروني الحقيقي (Gmail أو أي SMTP) — حتى تصل رموز التأكيد للبريد فعلًا
//   2) حساب المالك (الأدمن)
//   3) الدفع الإلكتروني (ميسّر)
// كلمات المرور والمفاتيح يكتبها صاحب الجهاز بنفسه هنا، وتُحفظ في server/.env فقط (لا تُرفع لأي مكان ولا تُكتب في الكود).

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import readline from 'node:readline';
import { spawnSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SERVER_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENV_FILE = path.join(SERVER_ROOT, '.env');
const APP_URL = 'http://localhost:5173';

// ——— إدخال من لوحة المفاتيح ———
function ask(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

/** إدخال مخفي: نجمة لكل حرف، والسؤال يبقى ظاهرًا (readline كان يمسح سطر السؤال عند الكتابة أو اللصق) */
function askHidden(question) {
  return new Promise((resolve) => {
    const stdin = process.stdin;
    process.stdout.write(question);
    if (!stdin.isTTY) {
      const rl = readline.createInterface({ input: stdin });
      rl.once('line', (answer) => {
        rl.close();
        resolve(answer.trim());
      });
      return;
    }
    let value = '';
    const finish = () => {
      stdin.off('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
      process.stdout.write(`  (${value.length} characters)\n`);
      resolve(value.trim());
    };
    const onData = (chunk) => {
      for (const ch of String(chunk).replace(/\x1b\[20[01]~/g, '')) {
        // سطر فارغ في بداية النص الملصوق لا يُنهي الإدخال قبل وصول الباسورد نفسه
        if (ch === '\r' || ch === '\n') {
          if (value.trim()) return finish();
          continue;
        }
        if (ch === '\u0003') {
          process.stdout.write('\n');
          process.exit(1);
        }
        if (ch === '\u007f' || ch === '\b') {
          if (value) {
            value = value.slice(0, -1);
            process.stdout.write('\b \b');
          }
        } else if (ch >= ' ') {
          value += ch;
          process.stdout.write('*');
        }
      }
      return undefined;
    };
    stdin.setRawMode(true);
    stdin.setEncoding('utf8');
    stdin.resume();
    stdin.on('data', onData);
  });
}

// ——— ملف .env ———
function readEnv() {
  return fs.existsSync(ENV_FILE) ? fs.readFileSync(ENV_FILE, 'utf8') : '';
}

function quote(value) {
  const v = String(value);
  return /^[A-Za-z0-9_@.:\-/+]*$/.test(v) ? v : `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/** يضيف أو يستبدل مفاتيح في server/.env مع الإبقاء على باقي الإعدادات */
function writeEnv(values, header) {
  let text = readEnv();
  const lines = text ? text.split(/\r?\n/) : [];
  const done = new Set();
  const out = lines.map((line) => {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=/);
    if (m && Object.prototype.hasOwnProperty.call(values, m[1])) {
      done.add(m[1]);
      return `${m[1]}=${quote(values[m[1]])}`;
    }
    return line;
  });
  const missing = Object.keys(values).filter((k) => !done.has(k));
  if (missing.length) {
    if (out.length && out[out.length - 1] !== '') out.push('');
    out.push(`# ${header}`);
    for (const k of missing) out.push(`${k}=${quote(values[k])}`);
  }
  text = out.join('\n').replace(/\n{3,}/g, '\n\n');
  if (!text.endsWith('\n')) text += '\n';
  fs.writeFileSync(ENV_FILE, text, { encoding: 'utf8', mode: 0o600 });
}

function line() {
  console.log('-'.repeat(64));
}

// ——— 1) البريد ———
async function setupEmail() {
  line();
  console.log(' EMAIL SETUP  (so verification codes really reach the inbox)');
  line();
  console.log(' Which email service will the site send from?');
  console.log('   1) Gmail  (easiest)');
  console.log('   2) Another provider (Zoho, Outlook/Office 365, your hosting, ...)');
  const kind = (await ask(' Choose 1 or 2 [1]: ')) || '1';

  let host;
  let port;
  let secure;
  let user;
  let pass;
  if (kind === '2') {
    host = await ask(' SMTP server (e.g. smtp.zoho.com): ');
    port = Number((await ask(' SMTP port [465]: ')) || 465);
    secure = port === 465;
    user = await ask(' SMTP username (usually the full email address): ');
    pass = await askHidden(' SMTP password: ');
  } else {
    console.log('');
    console.log(' Gmail needs an "App Password" (NOT your normal Gmail password):');
    console.log('   a) Turn on 2-Step Verification:  https://myaccount.google.com/signinoptions/twosv');
    console.log('   b) Create an App Password:       https://myaccount.google.com/apppasswords');
    console.log('      Name it "Fazaa", click Create, and copy the 16-letter password.');
    console.log('');
    const open = (await ask(' Open the App Passwords page in your browser now? (y/n) [y]: ')) || 'y';
    if (/^y/i.test(open)) spawn('cmd', ['/c', 'start', '', 'https://myaccount.google.com/apppasswords'], { detached: true, stdio: 'ignore' }).unref();
    user = await ask(' Your Gmail address (the site sends from it): ');
    for (let attempt = 1; attempt <= 3 && !pass; attempt++) {
      pass = (await askHidden(' Paste the 16-letter App Password (Ctrl+V or right-click), then Enter: ')).replace(/\s+/g, '');
      if (!/^[A-Za-z]{16}$/.test(pass)) {
        console.log(`   x You pasted ${pass.length} letters, but a Gmail App Password is exactly 16 letters.`);
        console.log('     Copy it again from the Google page (or create a new one) and paste it here.');
        pass = '';
      }
    }
    host = 'smtp.gmail.com';
    port = 465;
    secure = true;
  }
  if (!host || !user || !pass) {
    console.log('\n x Missing details — nothing was saved.');
    return;
  }

  console.log('\n Testing the connection and sending a test email to', user, '...');
  const { default: nodemailer } = await import('nodemailer');
  const transport = nodemailer.createTransport({ host, port, secure, auth: { user, pass }, requireTLS: !secure, connectionTimeout: 15000 });
  try {
    await transport.verify();
    await transport.sendMail({
      from: `"Fazaa" <${user}>`,
      to: user,
      subject: 'Fazaa email is working — البريد يعمل',
      text: 'Email sending for your Fazaa site is now set up. تم إعداد إرسال البريد لموقع فزعة بنجاح.',
    });
  } catch (err) {
    console.log('\n x It did not work:', err.code || '', err.message);
    if (err.code === 'EAUTH' || /535|534|Username and Password/i.test(err.message)) {
      console.log('   -> The email or App Password is wrong, or 2-Step Verification is not on.');
      console.log('      Create a new App Password and try again (use the App Password, not your Gmail password).');
    } else {
      console.log('   -> Check your internet connection. Some antivirus/firewalls block email ports 465/587.');
    }
    console.log('   Nothing was saved.');
    return;
  }

  writeEnv(
    { SMTP_HOST: host, SMTP_PORT: String(port), SMTP_SECURE: secure ? 'true' : 'false', SMTP_USER: user, SMTP_PASS: pass, SMTP_FROM: `فزعة <${user}>` },
    'Email (SMTP) — added by SETUP-SALLAH'
  );
  console.log('\n OK! A test email was sent to', user, '— check the inbox (and Spam).');
  console.log(' Saved in server/.env. The running site picks this up automatically within a few seconds');
  console.log(' (if it does not, close the black Fazaa window and open START-SALLAH.bat again).');
  console.log(' Then on the verification page click "Resend code".');
}

// ——— 2) حساب المالك ———
async function setupOwner() {
  line();
  console.log(' OWNER (ADMIN) ACCOUNT');
  line();
  console.log(' The owner account controls the whole platform (/admin).');
  console.log(' Tip: one Gmail can hold several Fazaa accounts using "+":');
  console.log('      you@gmail.com (owner), you+company@gmail.com (business), you+buyer@gmail.com (customer)');
  console.log('      all arrive in the same Gmail inbox.');
  const email = (await ask(' Owner email: ')).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.log(' x Invalid email — nothing was changed.');
    return;
  }
  const res = spawnSync(process.execPath, ['scripts/owner.js', '--email', email], { cwd: SERVER_ROOT, stdio: 'inherit' });
  if (res.status !== 0) {
    console.log(' x The owner account could not be prepared (see the message above).');
    console.log('   Make sure the site is running (START-SALLAH.bat) and try again.');
    return;
  }
  const file = path.join(SERVER_ROOT, 'data', 'OWNER-SETUP.txt');
  const link = fs.existsSync(file) ? (fs.readFileSync(file, 'utf8').match(/https?:\/\/\S+/) || [])[0] : null;
  if (link) {
    console.log(' Next: open the setup link, choose your password, then sign in.');
    console.log(' You will be asked to enable 2-step verification with an authenticator app (required for admins).');
    const open = (await ask(' Open the setup link in your browser now? (y/n) [y]: ')) || 'y';
    if (/^y/i.test(open)) spawn('cmd', ['/c', 'start', '', link], { detached: true, stdio: 'ignore' }).unref();
  }
}

// ——— 3) الدفع (ميسّر) ———
async function setupPayments() {
  line();
  console.log(' ONLINE PAYMENTS (Moyasar — Saudi gateway: mada, Visa, Mastercard, Apple Pay, STC Pay)');
  line();
  console.log(' 1) Create a Moyasar account:   https://dashboard.moyasar.com/register');
  console.log(' 2) In the dashboard open "Settings > API Keys" and copy the SECRET key.');
  console.log('    Use the TEST key (sk_test_...) to try payments with test cards — no real money.');
  console.log('    Use the LIVE key (sk_live_...) only after Moyasar activates your account.');
  const open = (await ask(' Open the Moyasar dashboard now? (y/n) [y]: ')) || 'y';
  if (/^y/i.test(open)) spawn('cmd', ['/c', 'start', '', 'https://dashboard.moyasar.com/'], { detached: true, stdio: 'ignore' }).unref();
  const key = await askHidden(' Paste the Secret key (sk_test_... or sk_live_...): ');
  if (!/^sk_(test|live)_[A-Za-z0-9]+$/.test(key)) {
    console.log(' x That does not look like a Moyasar secret key — nothing was saved.');
    return;
  }
  console.log(' Checking the key with Moyasar...');
  try {
    const res = await fetch('https://api.moyasar.com/v1/invoices?page=1', {
      headers: { Authorization: `Basic ${Buffer.from(`${key}:`).toString('base64')}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(15000),
    });
    if (res.status === 401 || res.status === 403) {
      console.log(' x Moyasar rejected this key. Copy the SECRET key again and retry. Nothing was saved.');
      return;
    }
    if (!res.ok) {
      console.log(` x Moyasar answered ${res.status}. Try again later. Nothing was saved.`);
      return;
    }
  } catch (err) {
    console.log(' x Could not reach Moyasar:', err.message, '— check the internet connection. Nothing was saved.');
    return;
  }
  const existing = readEnv().match(/^\s*MOYASAR_WEBHOOK_SECRET\s*=\s*(\S+)/m);
  const webhookSecret = existing ? existing[1].replace(/^"|"$/g, '') : crypto.randomBytes(24).toString('base64url');
  writeEnv({ MOYASAR_SECRET_KEY: key, MOYASAR_WEBHOOK_SECRET: webhookSecret }, 'Payments (Moyasar) — added by SETUP-SALLAH');
  console.log(`\n OK! Moyasar ${key.startsWith('sk_test_') ? 'TEST mode (no real money)' : 'LIVE mode'} is connected and saved in server/.env.`);
  console.log(' On this laptop, payments are confirmed when the buyer returns from the Moyasar page.');
  console.log(' When the site is published on a real https domain, add a webhook in the Moyasar dashboard:');
  console.log('   URL:          https://YOUR-DOMAIN/api/payments/moyasar/webhook');
  console.log('   Secret token: (the MOYASAR_WEBHOOK_SECRET value in server/.env)');
}

// ——— 4) الدخول بحساب جوجل ———
async function setupGoogle() {
  line();
  console.log(' SIGN IN WITH GOOGLE');
  line();
  const redirect = `${APP_URL}/api/auth/google/callback`;
  console.log(' Free, one time, about 5 minutes. Sign in with the Gmail you use for the site.');
  console.log('');
  console.log(' 1) Open  https://console.cloud.google.com/auth/overview');
  console.log('    If asked, create a project (any name, e.g. "Fazaa").');
  console.log(' 2) Click "Get started":');
  console.log('      App name: Fazaa   |  User support email: your Gmail');
  console.log('      Audience: External  |  Contact email: your Gmail  -> agree -> Create');
  console.log(' 3) Left menu "Clients" -> "Create client" -> Application type: Web application.');
  console.log('    Under "Authorized redirect URIs" click "Add URI" and paste exactly:');
  console.log(`      ${redirect}`);
  console.log('    (when the site is online, also add  https://YOUR-DOMAIN/api/auth/google/callback)');
  console.log(' 4) Click Create. A window shows the "Client ID" and "Client secret" —');
  console.log('    copy BOTH right away (you can also click "Download JSON" to keep a copy).');
  console.log(' 5) Left menu "Audience" -> "Publish app" -> Confirm  (so everyone can sign in, not only test users).');
  const open = (await ask(' Open Google Cloud now? (y/n) [y]: ')) || 'y';
  if (/^y/i.test(open)) spawn('cmd', ['/c', 'start', '', 'https://console.cloud.google.com/auth/overview'], { detached: true, stdio: 'ignore' }).unref();
  const clientId = (await ask(' Paste the Client ID: ')).trim();
  if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(clientId)) {
    console.log(' x That does not look like a Google Client ID (it ends with .apps.googleusercontent.com). Nothing was saved.');
    return;
  }
  const secret = (await askHidden(' Paste the Client secret (Ctrl+V or right-click), then Enter: ')).trim();
  if (!/^[\w-]{20,}$/.test(secret)) {
    console.log(' x That does not look like a Google Client secret. Nothing was saved.');
    return;
  }
  writeEnv({ GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: secret }, 'Sign in with Google — added by SETUP-SALLAH');
  console.log('\n OK! Google sign-in is saved in server/.env. The running site picks it up within a few seconds.');
  console.log(' The "Continue with Google" button now appears on the sign-in page, and new accounts');
  console.log(' sign up with Google only (older accounts and the admin still use email + password).');
  console.log(' Note: if you skipped step 5 ("Publish app"), only the test users listed under "Audience" can sign in.');
}

// ——— 5) رموز التحقق عبر واتساب (WhatsApp Business Platform من Meta) ———
/** رقم بالصيغة الدولية: يقبل 05XXXXXXXX (سعودي) و 01XXXXXXXXX (مصري) أو +رمز الدولة */
function normalizeMobile(input) {
  const digits = String(input).replace(/[^\d+]/g, '');
  if (/^05\d{8}$/.test(digits)) return `+966${digits.slice(1)}`;
  if (/^01[0125]\d{8}$/.test(digits)) return `+20${digits.slice(1)}`;
  if (/^00\d{8,15}$/.test(digits)) return `+${digits.slice(2)}`;
  if (/^\+\d{8,15}$/.test(digits)) return digits;
  if (/^\d{10,15}$/.test(digits)) return `+${digits}`;
  return null;
}

async function setupWhatsapp() {
  line();
  console.log(' WHATSAPP VIA META (Cloud API) — OPTIONAL, YOU DO NOT NEED THIS');
  line();
  console.log(' To verify company numbers automatically, link your WhatsApp from the SITE instead:');
  console.log('   Admin panel -> Integrations -> "Link with QR code" -> scan it from WhatsApp > Linked devices.');
  console.log(' No Facebook / Meta account is needed for that.');
  console.log('');
  const meta = (await ask(' Set up the Meta Cloud API anyway? (y/n) [n]: ')) || 'n';
  if (!/^y/i.test(meta)) {
    console.log(' OK — nothing changed.');
    return;
  }
  console.log('');
  console.log(' Before you start:');
  console.log('  - The number you connect here is used by Meta\'s API. It usually CANNOT stay active in the');
  console.log('    WhatsApp / WhatsApp Business app on a phone at the same time. A dedicated SIM is best.');
  console.log('  - Customers will see the business name and photo you set — and the number in its profile.');
  console.log('');
  console.log(' Steps (in your browser):');
  console.log('  1) https://business.facebook.com  -> create a business portfolio named "Fazaa".');
  console.log('  2) https://developers.facebook.com/apps  -> Create app -> type "Business" -> add the "WhatsApp" product.');
  console.log('  3) WhatsApp > API Setup -> "Add phone number": enter the number, verify it by SMS/call,');
  console.log('     and set the display name "Fazaa" (Meta reviews the name).');
  console.log('  4) WhatsApp Manager > Phone numbers > Profile: upload the Fazaa logo as the profile photo.');
  console.log('  5) WhatsApp Manager > Message templates > Create template:');
  console.log('       Category: AUTHENTICATION   Name: fazaa_code   Language: Arabic   Button: "Copy code"');
  console.log('     Wait until its status is "Active" (usually minutes).');
  console.log('  6) Business settings > Users > System users > Add (Admin) > Assign the app (full control) >');
  console.log('     Generate token with: whatsapp_business_messaging, whatsapp_business_management. Copy it.');
  console.log('  7) Add a payment method in WhatsApp Manager (codes are charged per message by Meta).');
  console.log('  8) From WhatsApp > API Setup copy the "Phone number ID" (a long number, NOT the phone number).');
  const open = (await ask(' Open Meta for Developers now? (y/n) [y]: ')) || 'y';
  if (/^y/i.test(open)) spawn('cmd', ['/c', 'start', '', 'https://developers.facebook.com/apps'], { detached: true, stdio: 'ignore' }).unref();

  const phoneNumberId = (await ask(' Phone number ID: ')).trim();
  if (!/^\d{8,25}$/.test(phoneNumberId)) {
    console.log(' x The Phone number ID is a long number shown on the API Setup page. Nothing was saved.');
    return;
  }
  const token = (await askHidden(' Paste the permanent access token (Ctrl+V or right-click), then Enter: ')).trim();
  if (!/^[A-Za-z0-9_-]{40,}$/.test(token)) {
    console.log(' x That does not look like a Meta access token. Nothing was saved.');
    return;
  }
  const template = ((await ask(' Template name [fazaa_code]: ')) || 'fazaa_code').trim();
  const language = ((await ask(' Template language code [ar]: ')) || 'ar').trim();
  if (!/^[a-z0-9_]{1,512}$/.test(template) || !/^[a-z]{2}(_[A-Z]{2})?$/.test(language)) {
    console.log(' x Invalid template name or language code. Nothing was saved.');
    return;
  }
  const to = normalizeMobile(await ask(' Your WhatsApp number for a test code (e.g. +9665XXXXXXXX or 01XXXXXXXXX): '));
  if (!to) {
    console.log(' x That is not a valid number — nothing was saved.');
    return;
  }

  console.log('\n Sending a test code on WhatsApp to', to, '...');
  // نفس كود الإرسال الذي يستخدمه الموقع، بالبيانات الجديدة (تُضبط مباشرة حتى تعمل إعادة المحاولة بدون إعادة تشغيل)
  process.env.SALLAH_SKIP_ENV_FILE = '1';
  const { config } = await import('../src/config.js');
  Object.assign(config.whatsapp, { token, phoneNumberId, template, language });
  const { sendWhatsappCode } = await import('../src/integrations/whatsapp.js');
  const code = String(crypto.randomInt(100000, 1000000));
  const result = await sendWhatsappCode(to, code);
  if (!result.delivered) {
    console.log(` x Meta rejected the message${result.status ? ` (HTTP ${result.status})` : ''}: ${result.detail || 'unknown error'}`);
    console.log('   Common causes: the template is not "Active" yet, wrong template name/language, the token is');
    console.log('   missing permissions, or no payment method. Nothing was saved.');
    return;
  }
  writeEnv(
    { WHATSAPP_PHONE_NUMBER_ID: phoneNumberId, WHATSAPP_TOKEN: token, WHATSAPP_TEMPLATE: template, WHATSAPP_TEMPLATE_LANG: language },
    'WhatsApp verification codes — added by SETUP-SALLAH'
  );
  console.log(`\n OK! Meta accepted the message — you should get the code ${code} on WhatsApp. Saved in server/.env.`);
  console.log(' The running site picks this up within a few seconds; company phone codes now go out on WhatsApp.');
}

// ——— القائمة ———
async function main() {
  console.log('');
  console.log('  ================================================');
  console.log('     FAZAA SETUP  -  settings for this computer');
  console.log('  ================================================');
  for (;;) {
    const env = readEnv();
    const has = (k) => new RegExp(`^\\s*${k}\\s*=\\s*\\S+`, 'm').test(env);
    console.log('');
    console.log(`   1) Email (real verification emails)     ${has('SMTP_HOST') ? '[configured]' : '[NOT set up]'}`);
    console.log('   2) Owner / admin account');
    console.log(`   3) Online payments (Moyasar)            ${has('MOYASAR_SECRET_KEY') ? '[configured]' : '[NOT set up]'}`);
    console.log(`   4) Sign in with Google                  ${has('GOOGLE_CLIENT_ID') ? '[configured]' : '[NOT set up]'}`);
    console.log(`   5) WhatsApp via Meta (optional)         ${has('WHATSAPP_TOKEN') ? '[configured]' : '[not needed — link WhatsApp from the admin panel]'}`);
    console.log('   0) Exit');
    const choice = await ask('\n  Choose a number: ');
    try {
      if (choice === '1') await setupEmail();
      else if (choice === '2') await setupOwner();
      else if (choice === '3') await setupPayments();
      else if (choice === '4') await setupGoogle();
      else if (choice === '5') await setupWhatsapp();
      else if (choice === '0' || choice === '') break;
    } catch (err) {
      console.log(' x Unexpected error:', err.message);
    }
  }
  console.log(`\n Done. Open the site: ${APP_URL}\n`);
  process.exit(0);
}

main();
