import net from 'node:net';
import { config } from '../config.js';
import { log } from '../lib/logger.js';

/**
 * فحص الملفات المرفوعة بـ ClamAV (clamd عبر TCP — بروتوكول INSTREAM).
 * فعّله بـ CLAMAV_HOST و CLAMAV_PORT. بدونه تُحفظ المستندات بحالة "لم يُفحص" وتظهر كذلك للإدارة
 * (مع بقاء الحمايات الأخرى: فحص نوع الملف الحقيقي، إعادة ترميز الصور، ورفض ملفات PDF التي تحتوي أكوادًا).
 */

export function antivirusStatus() {
  return config.clamav.host ? { configured: true, host: config.clamav.host, port: config.clamav.port } : { configured: false };
}

/** يعيد { status: 'clean' | 'infected' | 'not_scanned' | 'error', signature? } */
export function scanBuffer(buffer) {
  if (!config.clamav.host) return Promise.resolve({ status: 'not_scanned' });
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: config.clamav.host, port: config.clamav.port });
    let reply = '';
    let settled = false;
    const done = (result) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(20_000, () => {
      log.error('clamav scan timed out');
      done({ status: 'error' });
    });
    socket.on('error', (err) => {
      log.error('clamav unreachable', { message: err.message });
      done({ status: 'error' });
    });
    socket.on('data', (chunk) => {
      reply += chunk.toString('utf8');
    });
    socket.on('end', () => {
      const text = reply.replace(/\0/g, '').trim();
      if (/:\s*OK$/.test(text)) return done({ status: 'clean' });
      const found = text.match(/:\s*(.+)\s+FOUND$/);
      if (found) return done({ status: 'infected', signature: found[1] });
      log.error('clamav unexpected reply', { reply: text.slice(0, 200) });
      done({ status: 'error' });
    });
    socket.on('connect', () => {
      socket.write('zINSTREAM\0');
      const CHUNK = 64 * 1024;
      for (let i = 0; i < buffer.length; i += CHUNK) {
        const part = buffer.subarray(i, i + CHUNK);
        const size = Buffer.alloc(4);
        size.writeUInt32BE(part.length);
        socket.write(size);
        socket.write(part);
      }
      socket.write(Buffer.alloc(4)); // نهاية البيانات
    });
  });
}
