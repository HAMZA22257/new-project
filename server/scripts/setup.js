// معالج إعداد صلّح على هذا الجهاز (يُشغّل بدبل كليك على SETUP-SALLAH.bat):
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

/** إدخال مخفي (تظهر نجوم بدل الحروف) */
function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    process.stdout.write(question);
    rl._writeToOutput = (s) => {
      if (s.includes('\n') || s.includes('\r')) rl.output.write('\n');
      else if (s.length) rl.output.write('*');
    };
    rl.question('', (answer) => {
      rl.close();
      resolve(answer.trim());
    });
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
    console.log('      Name it "Sallah", click Create, and copy the 16-letter password.');
    console.log('');
    const open = (await ask(' Open the App Passwords page in your browser now? (y/n) [y]: ')) || 'y';
    if (/^y/i.test(open)) spawn('cmd', ['/c', 'start', '', 'https://myaccount.google.com/apppasswords'], { detached: true, stdio: 'ignore' }).unref();
    user = await ask(' Your Gmail address (the site sends from it): ');
    pass = (await askHidden(' Paste the 16-letter App Password (right-click to paste), then Enter: ')).replace(/\s+/g, '');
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
      from: `"Sallah" <${user}>`,
      to: user,
      subject: 'Sallah email is working ✓ — البريد يعمل',
      text: 'Email sending for your Sallah site is now set up. تم إعداد إرسال البريد لموقع صلّح بنجاح.',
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
    { SMTP_HOST: host, SMTP_PORT: String(port), SMTP_SECURE: secure ? 'true' : 'false', SMTP_USER: user, SMTP_PASS: pass, SMTP_FROM: `صلّح <${user}>` },
    'Email (SMTP) — added by SETUP-SALLAH'
  );
  console.log('\n OK! A test email was sent to', user, '— check the inbox (and Spam).');
  console.log(' Saved in server/.env. The running site picks this up automatically within a few seconds');
  console.log(' (if it does not, close the black Sallah window and open START-SALLAH.bat again).');
  console.log(' Then on the verification page click "Resend code" (اعادة ارسال الرمز).');
}

// ——— 2) حساب المالك ———
async function setupOwner() {
  line();
  console.log(' OWNER (ADMIN) ACCOUNT');
  line();
  console.log(' The owner account controls the whole platform (/admin).');
  console.log(' Tip: one Gmail can hold several Sallah accounts using "+":');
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

// ——— القائمة ———
async function main() {
  console.log('');
  console.log('  ================================================');
  console.log('     SALLAH SETUP  —  اعداد صلّح على هذا الجهاز');
  console.log('  ================================================');
  for (;;) {
    const env = readEnv();
    const has = (k) => new RegExp(`^\\s*${k}\\s*=\\s*\\S+`, 'm').test(env);
    console.log('');
    console.log(`   1) Email (real verification emails)     ${has('SMTP_HOST') ? '[configured]' : '[NOT set up]'}`);
    console.log('   2) Owner / admin account');
    console.log(`   3) Online payments (Moyasar)            ${has('MOYASAR_SECRET_KEY') ? '[configured]' : '[NOT set up]'}`);
    console.log('   0) Exit');
    const choice = await ask('\n  Choose a number: ');
    try {
      if (choice === '1') await setupEmail();
      else if (choice === '2') await setupOwner();
      else if (choice === '3') await setupPayments();
      else if (choice === '0' || choice === '') break;
    } catch (err) {
      console.log(' x Unexpected error:', err.message);
    }
  }
  console.log(`\n Done. Open the site: ${APP_URL}\n`);
  process.exit(0);
}

main();
