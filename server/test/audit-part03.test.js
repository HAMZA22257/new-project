// فحص الجزء ٣ (الرفع والملفات): كل اختبار هنا كان يفشل قبل الإصلاح.
import zlib from 'node:zlib';
import { test, before, after } from 'node:test';
import { setup, assert, createAdmin, verifiedCompany, makePdf } from './helpers.js';

let ctx;
let media;
before(async () => {
  ctx = await setup();
  media = await import('../src/services/media.js');
});
after(() => ctx.close());

const unsafe = (err) => err.code === 'unsafe_document';
const EVIL = '5 0 << /S /JavaScript /JS (app.alert(1)) >>';

function pdf(head, body, tail = '\nendstream\nendobj\n') {
  return Buffer.concat([
    Buffer.from(`%PDF-1.5\n1 0 obj\n${head}`, 'latin1'),
    body,
    Buffer.from(`${tail}2 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 2 0 R >>\n%%EOF\n`, 'latin1'),
  ]);
}

test('a PDF made of thousands of fake streams is rejected quickly instead of freezing the server', async () => {
  // قبل الإصلاح: كل «stream» يعيد البحث في الملف كله (300 ك.ب = 19 ثانية، والحد المسموح 10 م.ب = دقائق والخادم واقف عن الكل)
  const bomb = Buffer.from(`%PDF-1.5\n${'>>stream\n'.repeat(33_000)}endstream\n%%EOF\n`, 'latin1');
  await media.saveCompanyDocument(makePdf().buffer); // تسخين: أول حفظ يجهّز التخزين وما ينحسب من الوقت
  const started = Date.now();
  await assert.rejects(media.saveCompanyDocument(bomb), unsafe);
  const took = Date.now() - started;
  assert.ok(took < 6000, `the scan took ${took}ms`);
});

test('JavaScript in an object stream is found even when the stream keyword is written in a non-standard way', async () => {
  const dict = '<< /Type /ObjStm /N 1 /First 4 /Filter /FlateDecode >>';
  const body = zlib.deflateSync(Buffer.from(EVIL, 'latin1'));
  // نهاية السطر CR لحاله بعد stream
  await assert.rejects(media.saveCompanyDocument(pdf(`${dict}\rstream\r`, body)), unsafe);
  // تعليق بين القاموس وكلمة stream
  await assert.rejects(media.saveCompanyDocument(pdf(`${dict}\n%x\nstream\n`, body)), unsafe);
  // مسافات بعد كلمة stream
  await assert.rejects(media.saveCompanyDocument(pdf(`${dict}\nstream  \n`, body)), unsafe);
});

test('an object stream we cannot decompress is rejected even when a fake " obj" text follows its type', async () => {
  const hidden = pdf('<< /Type /ObjStm /N 1 /First 4 /Filter /LZWDecode /Note ( obj) >>\nstream\n', Buffer.from('not zlib, pretend LZW', 'latin1'));
  await assert.rejects(media.saveCompanyDocument(hidden), unsafe);
});

test('a normal PDF with a compressed object stream and a JPEG stream is still accepted', async () => {
  const ok = Buffer.concat([
    Buffer.from('%PDF-1.5\n1 0 obj\n<< /Type /ObjStm /N 1 /First 4 /Filter /FlateDecode >>\nstream\n', 'latin1'),
    zlib.deflateSync(Buffer.from('5 0 << /Type /Page /Count 1 >>', 'latin1')),
    Buffer.from('\nendstream\nendobj\n3 0 obj\n<< /Type /XObject /Subtype /Image /Filter /DCTDecode >>\nstream\n\xff\xd8\xff\xe0 jpeg bytes\nendstream\nendobj\n', 'latin1'),
    Buffer.from('4 0 obj << /Title (Upstream report) >> endobj\ntrailer << /Root 2 0 R >>\n%%EOF\n', 'latin1'),
  ]);
  assert.equal((await media.saveCompanyDocument(ok)).mime, 'application/pdf');
});

test('huge images uploaded at the same time are decoded one at a time (memory stays bounded)', async () => {
  const sharp = (await import('sharp')).default;
  // ~19 ميجابكسل وملفها أقل من 100 ك.ب: فكها يأخذ ~150 ميجا ذاكرة. قبل الإصلاح: أربع مع بعض = ~600 ميجا
  const png = await sharp({ create: { width: 4400, height: 4400, channels: 4, background: { r: 10, g: 200, b: 90, alpha: 0.5 } } })
    .png({ progressive: true })
    .toBuffer();
  const { photoHasContact } = await import('../src/services/chatGuard.js');
  const base = process.memoryUsage().rss;
  let peak = base;
  const timer = setInterval(() => {
    peak = Math.max(peak, process.memoryUsage().rss);
  }, 5);
  // رفع صور + فحص صور المحادثة بنفس اللحظة (فحص المحادثة يفك الصورة قبل ما يسأل الذكاء الاصطناعي)
  await Promise.all([media.processImage(png), media.processImage(png), photoHasContact(png).catch(() => {}), photoHasContact(png).catch(() => {})]);
  clearInterval(timer);
  const grew = Math.round((peak - base) / 1048576);
  assert.ok(grew < 320, `memory grew by ${grew}MB`);
});

test('pausing the company intro video also hides videos uploaded before the pause', async () => {
  const { config } = await import('../src/config.js');
  const admin = await createAdmin(ctx);
  const { companyId, slug } = await verifiedCompany(ctx, admin);
  const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypmp42', 'latin1'), Buffer.alloc(64, 1)]);
  const video = await media.saveVideo(mp4, 'company-video');
  await ctx.sql`UPDATE companies SET intro_video = ${video.key}, intro_video_mime = ${video.mime} WHERE id = ${companyId}`;
  const visitor = ctx.client();
  const saved = config.companyIntroVideo;
  try {
    config.companyIntroVideo = true;
    assert.equal((await visitor.get(`/api/companies/${slug}/video`)).status, 200);
    config.companyIntroVideo = false;
    assert.equal((await visitor.get(`/api/companies/${slug}/video`)).status, 404, 'the video is not served while the feature is paused');
    assert.equal((await visitor.get(`/api/companies/${slug}`)).body.company.introVideo, null, 'the page does not link to it either');
  } finally {
    config.companyIntroVideo = saved;
  }
});
