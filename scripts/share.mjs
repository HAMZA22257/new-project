// رابط تجربة مؤقت للناس (Cloudflare Tunnel مجاني بدون حساب): يشغّل الموقع زي START-FAZAA ويطلع رابط https.
// الرابط يشتغل طول ما النافذة مفتوحة والجهاز شغال، ويتغير كل مرة.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tunnel = spawn('cloudflared', ['tunnel', '--no-autoupdate', '--url', 'http://localhost:5173'], { stdio: ['ignore', 'pipe', 'pipe'] });
tunnel.on('error', () => { console.error('cloudflared is not installed: https://github.com/cloudflare/cloudflared/releases'); process.exit(1); });

const url = await new Promise((resolve, reject) => {
  let buf = '';
  const onData = (d) => {
    buf += d;
    const m = buf.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
    if (m) resolve(m[0]);
  };
  tunnel.stdout.on('data', onData);
  tunnel.stderr.on('data', onData);
  tunnel.on('exit', (code) => reject(new Error(`cloudflared exited (${code}):\n${buf.slice(-800)}`)));
});

fs.writeFileSync(path.join(ROOT, 'share-link.txt'), url + '\n');
console.log(`\n==============================\n  رابط التجربة: ${url}\n==============================\n`);

// الخادم يقبل الطلبات من الرابط الجديد، وروابط الإيميلات تشاور عليه، وعنوان الزائر الحقيقي يوصل من Cloudflare
const site = spawn(process.execPath, [path.join(ROOT, 'scripts', 'dev.mjs')], {
  cwd: ROOT,
  stdio: 'inherit',
  env: { ...process.env, APP_URL: url, EXTRA_ORIGINS: url, TRUST_PROXY: '1', FAZAA_EMAIL_SIGNUP: '1' },
});
const stop = () => { tunnel.kill(); site.kill(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
site.on('exit', stop);
tunnel.on('exit', stop);
