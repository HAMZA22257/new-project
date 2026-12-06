// فحص الجزء ١٥ (الإشعارات): كل اختبار هنا يفشل بدون الإصلاح المقابل.
import net from 'node:net';
import { once } from 'node:events';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import nodemailer from 'nodemailer';

// خادم SMTP وهمي يعدّ الاتصالات المفتوحة بنفس اللحظة
function fakeSmtp() {
  let open = 0;
  const stats = { peak: 0, delivered: 0 };
  const server = net.createServer((socket) => {
    open++;
    stats.peak = Math.max(stats.peak, open);
    socket.on('close', () => open--);
    socket.on('error', () => {});
    let data = false;
    socket.write('220 fake ESMTP\r\n');
    socket.on('data', (chunk) => {
      const text = chunk.toString();
      if (data) {
        if (!text.endsWith('\r\n.\r\n')) return;
        data = false;
        stats.delivered++;
        return setTimeout(() => socket.write('250 queued\r\n'), 30);
      }
      for (const line of text.split('\r\n').filter(Boolean)) {
        const cmd = line.slice(0, 4).toUpperCase();
        if (cmd === 'EHLO') socket.write('250 fake\r\n');
        else if (cmd === 'DATA') {
          data = true;
          socket.write('354 go\r\n');
        } else if (cmd === 'QUIT') socket.end('221 bye\r\n');
        else socket.write('250 ok\r\n');
      }
    });
  });
  return { server, stats };
}

test('many notification emails at once share a few SMTP connections instead of one connection each', async () => {
  const { smtpOptions } = await import('../src/integrations/email.js');
  const { server, stats } = fakeSmtp();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  // نفس إعدادات الموقع، موجّهة للخادم الوهمي (بلا TLS لأنه محلي)
  const transport = nodemailer.createTransport({ ...smtpOptions(), host: '127.0.0.1', port: server.address().port, secure: false, requireTLS: false, ignoreTLS: true, auth: undefined });
  try {
    await Promise.all(Array.from({ length: 40 }, (_, i) => transport.sendMail({ from: 'a@fazaa.test', to: `u${i}@fazaa.test`, subject: 's', text: 't' })));
    assert.equal(stats.delivered, 40);
    assert.ok(stats.peak <= 5, `opened ${stats.peak} SMTP connections at the same time`);
  } finally {
    transport.close();
    server.close();
  }
});
