// فحص الأمان (2026-11-16): الـPDF اللي يخبّي /JavaScript داخل ستريم مضغوط (ObjStm) يُرفض، والـPDF الحديث السليم يُقبل.
import zlib from 'node:zlib';
import { test, before, after } from 'node:test';
import { setup, assert } from './helpers.js';

let ctx;
let saveCompanyDocument;
before(async () => {
  ctx = await setup();
  ({ saveCompanyDocument } = await import('../src/services/media.js'));
});
after(() => ctx.close());

/** PDF فيه ستريم كائنات (ObjStm) بالقاموس والمحتوى المطلوبين */
function pdfWithObjStm(inner, { dict = '/Type /ObjStm /N 1 /First 4 /Filter /FlateDecode', compress = true } = {}) {
  const body = compress ? zlib.deflateSync(Buffer.from(inner, 'latin1')) : Buffer.from(inner, 'latin1');
  return Buffer.concat([
    Buffer.from(`%PDF-1.5\n1 0 obj\n<< ${dict} /Length ${body.length} >>\nstream\n`, 'latin1'),
    body,
    Buffer.from('\nendstream\nendobj\n2 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 2 0 R >>\n%%EOF\n', 'latin1'),
  ]);
}

const unsafe = (err) => err.code === 'unsafe_document';

test('a modern PDF with a harmless compressed object stream is accepted', async () => {
  const saved = await saveCompanyDocument(pdfWithObjStm('5 0 << /Type /Page /Count 1 >>'));
  assert.equal(saved.mime, 'application/pdf');
});

test('JavaScript hidden inside a compressed object stream is rejected', async () => {
  await assert.rejects(saveCompanyDocument(pdfWithObjStm('5 0 << /S /JavaScript /JS (app.alert(1)) >>')), unsafe);
});

test('the same trick with an escaped /ObjStm name and an escaped JavaScript name is rejected', async () => {
  const hidden = pdfWithObjStm('5 0 << /S /J#61vaScript /J#53 (app.alert(1)) >>', { dict: '/Type /Obj#53tm /N 1 /First 4 /Filter /FlateDecode' });
  await assert.rejects(saveCompanyDocument(hidden), unsafe);
});

test('an object stream we cannot decompress is rejected instead of passed unchecked', async () => {
  await assert.rejects(saveCompanyDocument(pdfWithObjStm('not a zlib stream at all', { compress: false })), unsafe);
  await assert.rejects(saveCompanyDocument(pdfWithObjStm('5 0 << /Type /Page >>', { dict: '/Type /ObjStm /N 1 /First 4 /Filter /LZWDecode', compress: false })), unsafe);
});

test('an object stream hidden by a long dictionary or an "(endobj)" string is still inspected and rejected', async () => {
  const evil = '5 0 << /S /JavaScript /JS (app.alert(1)) >>';
  const padded = pdfWithObjStm(evil, { dict: `/Type /ObjStm /N 1 /First 4 /Filter /FlateDecode /Pad (${'A'.repeat(700)})` });
  await assert.rejects(saveCompanyDocument(padded), unsafe);
  const endobjString = pdfWithObjStm(evil, { dict: '/Type /ObjStm /N 1 /First 4 /Filter /FlateDecode /Foo (endobj)' });
  await assert.rejects(saveCompanyDocument(endobjString), unsafe);
  // ولا يختبي في ستريم عادي مضغوط (مو ObjStm)
  const plainStream = pdfWithObjStm(evil, { dict: '/Filter /FlateDecode' });
  await assert.rejects(saveCompanyDocument(plainStream), unsafe);
});

test('a PDF with a stream that is not zlib (for example a JPEG image) is still accepted', async () => {
  const saved = await saveCompanyDocument(pdfWithObjStm('\xff\xd8\xff\xe0 not zlib image bytes', { dict: '/Type /XObject /Subtype /Image /Filter /DCTDecode', compress: false }));
  assert.equal(saved.mime, 'application/pdf');
});
