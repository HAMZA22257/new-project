import crypto from 'node:crypto';
import { sql } from '../db/index.js';
import { HttpError } from '../lib/errors.js';
import { config } from '../config.js';

/*
  منع الإرسال المكرر: نفس المستخدم يرسل نفس المحتوى لنفس العنوان خلال ثواني
  (ضغط "أرسل" مرتين، أو النت بطيء وأعاد الإرسال) ← يرجع له نفس الرد الأول بدل ما ينشأ طلب أو رسالة ثانية.
  يعتمد على محتوى الطلب نفسه (النص + الصور)، فما يحتاج أي شي من المتصفح.
*/

const stable = (value) =>
  JSON.stringify(value, (_k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));

function fingerprint(req) {
  const many = Array.isArray(req.files) ? req.files : Object.values(req.files || {}).flat();
  const files = [...many, ...(req.file ? [req.file] : [])].map(
    (f) => `${f.fieldname}:${f.size}:${crypto.createHash('sha256').update(f.buffer || '').digest('hex')}`
  );
  return crypto
    .createHash('sha256')
    .update(`${req.user.id}|${req.method}|${req.baseUrl}${req.path}|${stable(req.body ?? {})}|${files.join(',')}`)
    .digest('hex');
}

/** windowSec: كم ثانية نعتبر فيها نفس الإرسال تكرار */
export function dedupe(windowSec = 60) {
  return async (req, res, next) => {
    // الاختبارات القديمة ترسل نفس الطلب مرتين عمدًا — الحماية تنفحص في round13 (DEDUPE_IN_TESTS=1)
    if (!req.user || (config.isTest && process.env.DEDUPE_IN_TESTS !== '1')) return next();
    const hash = fingerprint(req);
    await sql`DELETE FROM recent_submissions WHERE hash = ${hash} AND created_at < now() - make_interval(secs => ${windowSec})`;
    const [mine] = await sql`INSERT INTO recent_submissions (hash) VALUES (${hash}) ON CONFLICT DO NOTHING RETURNING hash`;
    if (!mine) {
      const [prev] = await sql`SELECT status, body FROM recent_submissions WHERE hash = ${hash}`;
      if (prev?.status) {
        res.setHeader('Idempotent-Replay', 'true');
        return res.status(prev.status).json(prev.body);
      }
      // الأول لسه يتنفذ
      return next(new HttpError(409, 'duplicate_submission'));
    }
    const send = res.json.bind(res);
    res.json = (body) => {
      // نحفظ الرد الناجح قبل ما نرسله (عشان التكرار اللي يوصل بعده مباشرة ياخذ نفس الرد)، والفشل نمسحه عشان يقدر يعيد
      const save = res.statusCode < 300 ? sql`UPDATE recent_submissions SET status = ${res.statusCode}, body = ${sql.json(body ?? {})} WHERE hash = ${hash}` : sql`DELETE FROM recent_submissions WHERE hash = ${hash}`;
      save.then(() => send(body), () => send(body));
      return res;
    };
    res.on('finish', () => {
      if (res.statusCode >= 300) sql`DELETE FROM recent_submissions WHERE hash = ${hash}`.catch(() => {});
    });
    next();
  };
}
