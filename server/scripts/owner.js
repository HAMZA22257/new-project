// حساب مالك المنصة (المدير) — يُدار من الخادم فقط، ولا توجد أي طريقة لإنشاء مدير من الموقع أو من ملفات الإعداد.
//
//   npm run owner -- --email you@example.com [--name "اسمك"]   إنشاء حساب المالك أو إصدار رابط إعداد جديد
//   npm run owner -- --email you@example.com --reset-2fa       إذا فقدت جوال التحقق بخطوتين
//   أضف --print لعرض الرابط في الطرفية (على الاستضافة حيث لا يمكن فتح الملف)
//
// لا تُكتب كلمة مرور هنا أبدًا: يُنشأ رابط لمرة واحدة (صالح 24 ساعة) تختار منه كلمة المرور بنفسك،
// ويُحفظ الرابط في الملف data/OWNER-SETUP.txt على الخادم فقط (صلاحيات قراءة للمالك فقط).

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from '../src/config.js';
import { sql, one, closeDb } from '../src/db/index.js';
import { runMigrations } from '../src/db/migrate.js';
import { hashPassword } from '../src/lib/password.js';
import { randomToken, sha256 } from '../src/lib/crypto.js';

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 ? process.argv[i + 1] : undefined;
}
const has = (flag) => process.argv.includes(`--${flag}`);

const email = String(arg('email') || '').trim().toLowerCase();
const name = String(arg('name') || 'مالك صلّح').trim().slice(0, 80);

if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error('Specify your real email: npm run owner -- --email you@example.com');
  process.exit(1);
}

try {
  await runMigrations();

  const otherAdmin = await one(sql`SELECT email FROM users WHERE role = 'admin' AND email <> ${email} AND status <> 'deleted'`);
  if (otherAdmin && !has('force')) {
    console.error(`An owner account already exists (${otherAdmin.email}). The platform is designed for one owner. Add --force to create another admin.`);
    process.exit(1);
  }

  // كلمة مرور عشوائية لا يعرفها أحد — المالك يختار كلمته بنفسه عبر الرابط
  const placeholderHash = await hashPassword(crypto.randomBytes(32).toString('hex'));
  const token = randomToken(32);

  await sql.begin(async (tx) => {
    let user = await one(tx`SELECT * FROM users WHERE email = ${email}`);
    if (!user) {
      [user] = await tx`
        INSERT INTO users (name, email, password_hash, role, email_verified_at, password_changed_at)
        VALUES (${name}, ${email}, ${placeholderHash}, 'admin', now(), now()) RETURNING id`;
      await tx`INSERT INTO audit_logs (action, target_type, target_id) VALUES ('cli.owner_created', 'user', ${user.id})`;
    } else {
      if (user.role === 'company') {
        throw new Error('This email belongs to a company account. Use a separate email for the owner account.');
      }
      await tx`
        UPDATE users SET role = 'admin', status = 'active', email_verified_at = COALESCE(email_verified_at, now()),
          failed_logins = 0, locked_until = NULL, updated_at = now()
        WHERE id = ${user.id}`;
      if (has('reset-2fa')) {
        await tx`UPDATE users SET totp_enabled = false, totp_secret_enc = NULL, totp_last_step = NULL, recovery_codes = NULL WHERE id = ${user.id}`;
        await tx`INSERT INTO audit_logs (action, target_type, target_id) VALUES ('cli.owner_2fa_reset', 'user', ${user.id})`;
      }
      await tx`DELETE FROM sessions WHERE user_id = ${user.id}`;
      await tx`INSERT INTO audit_logs (action, target_type, target_id) VALUES ('cli.owner_setup_link', 'user', ${user.id})`;
    }
    await tx`DELETE FROM auth_tokens WHERE user_id = ${user.id} AND purpose = 'reset_password'`;
    await tx`
      INSERT INTO auth_tokens (user_id, purpose, token_hash, expires_at)
      VALUES (${user.id}, 'reset_password', ${sha256(token)}, now() + interval '24 hours')`;
  });

  const link = `${config.appUrl}/reset-password?token=${encodeURIComponent(token)}&welcome=1`;
  const file = path.join(config.dataDir, 'OWNER-SETUP.txt');
  fs.writeFileSync(
    file,
    [
      'Sallah — owner account setup link (SECRET — do not share)',
      'صلّح — رابط إعداد حساب المالك (سري — لا تشاركه مع أحد)',
      '',
      `Email / البريد: ${email}`,
      '',
      'Open this link and choose your password / افتح الرابط واختر كلمة المرور:',
      link,
      '',
      '• One-time link, valid for 24 hours. / الرابط يعمل مرة واحدة وينتهي بعد 24 ساعة.',
      '• After setting the password, sign in — you will be asked to enable two-step verification (Google/Microsoft Authenticator).',
      '• Delete this file after use. / احذف هذا الملف بعد الاستخدام.',
      '',
    ].join('\n'),
    { encoding: 'utf8', mode: 0o600 }
  );

  console.log(`\n✔ Owner account ready: ${email}`);
  console.log(`  One-time setup link saved to: ${file}`);
  console.log('  (secret, single use, valid 24 hours)\n');
  // على الاستضافة (مثل Shell في Render) لا يمكن فتح الملف بسهولة: --print يعرض الرابط هنا لمن يشغّل الأمر فقط
  if (has('print')) console.log(`  Setup link / رابط الإعداد:\n  ${link}\n`);
} catch (err) {
  console.error('Failed:', err.message);
  process.exitCode = 1;
} finally {
  await closeDb();
}
