// جولة ٢٦: بث الفيديو بالأجزاء على تخزين S3 (Cloudflare R2 وغيره) — بخادم S3 وهمي محلي
import http from 'node:http';
import { once } from 'node:events';
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany } from './helpers.js';

const objects = new Map();
const ranges = [];
// يكفي من S3 اللي يستخدمه الموقع: حفظ، قراءة (مع Range مثل S3 بالضبط)، حذف
const s3 = http.createServer(async (req, res) => {
  const key = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/bucket\//, '');
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const xmlError = (status, code) => res.writeHead(status, { 'content-type': 'application/xml' }).end(`<?xml version="1.0"?><Error><Code>${code}</Code><Message>${code}</Message></Error>`);
  if (req.method === 'PUT') {
    objects.set(key, Buffer.concat(chunks));
    return res.writeHead(200, { etag: '"x"' }).end();
  }
  if (req.method === 'DELETE') {
    objects.delete(key);
    return res.writeHead(204).end();
  }
  if (req.method === 'HEAD') return res.writeHead(200).end();
  const body = objects.get(key);
  if (!body) return xmlError(404, 'NoSuchKey');
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (!m) return res.writeHead(200, { 'content-length': body.length, 'content-type': 'application/octet-stream' }).end(body);
  ranges.push(req.headers.range);
  const start = m[1] ? Number(m[1]) : Math.max(0, body.length - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), body.length - 1) : body.length - 1;
  if (start >= body.length || start > end) return xmlError(416, 'InvalidRange');
  res.writeHead(206, { 'content-length': end - start + 1, 'content-range': `bytes ${start}-${end}/${body.length}`, 'content-type': 'application/octet-stream' }).end(body.subarray(start, end + 1));
});

let ctx;
before(async () => {
  s3.listen(0, '127.0.0.1');
  await once(s3, 'listening');
  ctx = await setup({
    STORAGE_DRIVER: 's3',
    S3_BUCKET: 'bucket',
    S3_REGION: 'us-east-1',
    S3_ENDPOINT: `http://127.0.0.1:${s3.address().port}`,
    S3_ACCESS_KEY_ID: 'test-key',
    S3_SECRET_ACCESS_KEY: 'test-secret',
    S3_FORCE_PATH_STYLE: '1',
  });
});
after(async () => {
  await ctx.close();
  s3.close();
});

test('on S3 storage a video is read and sent only in the part the phone asked for', async () => {
  const admin = await createAdmin(ctx);
  const co = await verifiedCompany(ctx, admin);
  const video = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(5000, 9), Buffer.from('TAIL')]);
  const up = await co.owner.upload('/api/company/intro-video', 'video', { buffer: video, type: 'video/webm', name: 'v.webm' });
  assert.equal(up.status, 200, JSON.stringify(up.body));
  assert.ok([...objects.values()].some((b) => b.equals(video)), 'the video was stored in S3');

  const url = `/api/companies/${co.slug}/video`;
  const anon = ctx.client();
  const whole = await anon.get(url);
  assert.equal(whole.status, 200);
  assert.ok(whole.buffer.equals(video));

  const part = await anon.get(url, { headers: { range: 'bytes=0-1' } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), `bytes 0-1/${video.length}`);
  assert.ok(part.buffer.equals(video.subarray(0, 2)));
  assert.ok(ranges.includes('bytes=0-1'), 'the range was asked from S3, not cut after reading the whole file');

  assert.equal((await anon.get(url, { headers: { range: 'bytes=-4' } })).buffer.toString(), 'TAIL');
  const open = await anon.get(url, { headers: { range: 'bytes=5000-' } });
  assert.equal(open.status, 206);
  assert.equal(open.buffer.length, video.length - 5000);
  assert.equal((await anon.get(url, { headers: { range: 'bytes=999999-' } })).status, 416);
});
