import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { config } from '../config.js';

/*
  ملفات Excel (‎.xlsx) بهوية فزعة — بدون أي مكتبة خارجية:
    - شريط علوي فاتح فيه شعار فزعة والعنوان، وصف الأعمدة بالنعناعي وخط أبيض عريض
    - الورقة من اليمين لليسار، الصفوف الأولى مثبّتة، صفوف بالتناوب بلون فاتح
    - قوائم منسدلة جاهزة (ما يحتاج المستخدم يكتب التصنيف أو المدينة) وتنبيه لو كتب قيمة غلط
    - ورقة "طريقة التعبئة" بخطوات مرقّمة وشرح كل عمود
  الملف ZIP فيه ملفات XML (معيار Office Open XML) — يفتح في Excel وGoogle Sheets وNumbers.
*/

const COLORS = { mint: 'FF6B9071', brand: 'FF375534', ink: 'FF1F2A24', muted: 'FF5F6B62', faint: 'FF8A968E', line: 'FFE3EAE6', soft: 'FFF4F8EE', mintSoft: 'FFE7F8EF', sunSoft: 'FFFFF6D6', sunInk: 'FF8A6400', zebra: 'FFFAFDFB', white: 'FFFFFFFF' };
const FONT = 'Arial';

// ——— أدوات XML ———
const INVALID_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g; // eslint-disable-line no-control-regex
const esc = (v) =>
  String(v ?? '')
    .replace(INVALID_XML, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export function colName(i) {
  let n = i + 1;
  let s = '';
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

// ——— الأنماط (styles.xml) ———
// أرقام الأنماط المستخدمة في الخلايا
const S = {
  title: 1, subtitle: 2, band: 3, header: 4,
  text: 5, number: 6, money: 7, date: 8,
  exText: 9, exNumber: 10, exMoney: 11,
  zText: 12, zNumber: 13, zMoney: 14, zDate: 15,
  stepNo: 16, stepText: 17, note: 18, footer: 19, section: 20, keyCell: 21, exDate: 22,
};

function stylesXml() {
  const font = (opts) =>
    `<font>${opts.b ? '<b/>' : ''}${opts.i ? '<i/>' : ''}<sz val="${opts.sz || 11}"/><color rgb="${opts.color || COLORS.ink}"/><name val="${FONT}"/><family val="2"/></font>`;
  const fonts = [
    font({}), // 0
    font({ b: true, sz: 18, color: COLORS.brand }), // 1 العنوان
    font({ sz: 11, color: COLORS.muted }), // 2 الوصف
    font({ b: true, sz: 11, color: COLORS.white }), // 3 رأس الجدول
    font({ i: true, sz: 11, color: COLORS.sunInk }), // 4 صف المثال
    font({ b: true, sz: 14, color: COLORS.white }), // 5 رقم الخطوة
    font({ b: true, sz: 12 }), // 6 نص عريض
    font({ sz: 9, color: COLORS.faint }), // 7 تذييل
  ];
  const solid = (rgb) => `<fill><patternFill patternType="solid"><fgColor rgb="${rgb}"/><bgColor indexed="64"/></patternFill></fill>`;
  const fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>', solid(COLORS.soft), solid(COLORS.mint), solid(COLORS.sunSoft), solid(COLORS.zebra), solid(COLORS.mintSoft)];
  const side = (name, rgb) => `<${name} style="thin"><color rgb="${rgb}"/></${name}>`;
  const box = (rgb) => `<border>${side('left', rgb)}${side('right', rgb)}${side('top', rgb)}${side('bottom', rgb)}<diagonal/></border>`;
  const borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>', box(COLORS.line), box(COLORS.brand)];
  const align = (h = 'right', wrap = true) => `<alignment horizontal="${h}" vertical="center"${wrap ? ' wrapText="1"' : ''} readingOrder="2"/>`;
  const xf = (fontId, fillId, borderId, numFmtId = 0, h = 'right', wrap = true) =>
    `<xf numFmtId="${numFmtId}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0" applyFont="1" applyFill="1" applyBorder="1"${numFmtId ? ' applyNumberFormat="1"' : ''} applyAlignment="1">${align(h, wrap)}</xf>`;
  const xfs = [
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>', // 0
    xf(1, 2, 0, 0, 'right', false), // 1 title
    xf(2, 2, 0), // 2 subtitle
    xf(0, 2, 0), // 3 band
    xf(3, 3, 2, 0, 'center'), // 4 header
    xf(0, 0, 1), // 5 text
    xf(0, 0, 1, 0, 'center'), // 6 number (تنسيق عام: 20 أو 2.5)
    xf(0, 0, 1, 165, 'center'), // 7 money
    xf(0, 0, 1, 166, 'center'), // 8 date
    xf(4, 4, 1), // 9 example text
    xf(4, 4, 1, 0, 'center'), // 10 example number
    xf(4, 4, 1, 165, 'center'), // 11 example money
    xf(0, 5, 1), // 12 zebra text
    xf(0, 5, 1, 0, 'center'), // 13 zebra number
    xf(0, 5, 1, 165, 'center'), // 14 zebra money
    xf(0, 5, 1, 166, 'center'), // 15 zebra date
    xf(5, 3, 0, 0, 'center'), // 16 step number
    xf(6, 0, 0), // 17 step text
    xf(0, 0, 0), // 18 note
    xf(7, 0, 0), // 19 footer
    xf(6, 6, 0), // 20 section heading
    xf(6, 6, 1), // 21 key cell (column name in the guide)
    xf(4, 4, 1, 166, 'center'), // 22 example date
  ];
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="3"><numFmt numFmtId="164" formatCode="#,##0"/><numFmt numFmtId="165" formatCode="#,##0.00"/><numFmt numFmtId="166" formatCode="yyyy-mm-dd"/></numFmts>
<fonts count="${fonts.length}">${fonts.join('')}</fonts>
<fills count="${fills.length}">${fills.join('')}</fills>
<borders count="${borders.length}">${borders.join('')}</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;
}

// ——— الخلايا ———
const EXCEL_EPOCH = Date.UTC(1899, 11, 30);
function cell(ref, value, style) {
  if (value == null || value === '') return `<c r="${ref}" s="${style}"/>`;
  if (typeof value === 'number' && Number.isFinite(value)) return `<c r="${ref}" s="${style}"><v>${value}</v></c>`;
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    // التاريخ بتوقيت الرياض كرقم تسلسلي (يتنسق في Excel كتاريخ)
    const serial = (value.getTime() + 3 * 3600_000 - EXCEL_EPOCH) / 86_400_000;
    return `<c r="${ref}" s="${style}"><v>${Math.floor(serial)}</v></c>`;
  }
  if (typeof value === 'boolean') value = value ? 'نعم' : 'لا';
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>`;
}
const row = (r, cells, height) => `<row r="${r}"${height ? ` ht="${height}" customHeight="1"` : ''}>${cells.join('')}</row>`;

const TYPE_STYLE = {
  plain: { text: S.text, number: S.number, money: S.money, date: S.date },
  zebra: { text: S.zText, number: S.zNumber, money: S.zMoney, date: S.zDate },
  example: { text: S.exText, number: S.exNumber, money: S.exMoney, date: S.exDate },
};

// ——— ورقة جدول (بيانات أو قالب للتعبئة) ———
function tableSheet(sheet, ctx) {
  const cols = sheet.columns;
  const last = colName(cols.length - 1);
  const top = [];
  const merges = [];
  const hasLogo = !!ctx.logo && sheet.logo !== false;
  // صف 1: الشعار + العنوان، صف 2: الوصف، صف 3: رأس الجدول
  const titleFrom = hasLogo && cols.length > 1 ? 1 : 0;
  top.push(
    row(
      1,
      cols.map((_, i) => cell(`${colName(i)}1`, i === titleFrom ? sheet.title || '' : '', i === titleFrom ? S.title : S.band)),
      46
    )
  );
  merges.push(`${colName(titleFrom)}1:${last}1`);
  top.push(row(2, cols.map((_, i) => cell(`${colName(i)}2`, i === 0 ? sheet.subtitle || '' : '', i === 0 ? S.subtitle : S.band)), sheet.subtitle ? 30 : 8));
  merges.push(`A2:${last}2`);
  top.push(row(3, cols.map((c, i) => cell(`${colName(i)}3`, `${c.header}${c.required ? ' *' : ''}`, S.header)), 30));

  const body = [];
  let r = 4;
  if (sheet.example) {
    body.push(row(r, cols.map((c, i) => cell(`${colName(i)}${r}`, sheet.example[i], TYPE_STYLE.example[c.type || 'text'])), 26));
    r++;
  }
  (sheet.rows || []).forEach((values, idx) => {
    const tone = sheet.zebra && idx % 2 ? 'zebra' : 'plain';
    body.push(row(r, cols.map((c, i) => cell(`${colName(i)}${r}`, values[i], TYPE_STYLE[tone][c.type || 'text']))));
    r++;
  });
  for (let k = 0; k < (sheet.blankRows || 0); k++) {
    const tone = sheet.zebra && (k + (sheet.rows?.length || 0)) % 2 ? 'zebra' : 'plain';
    body.push(row(r, cols.map((c, i) => cell(`${colName(i)}${r}`, null, TYPE_STYLE[tone][c.type || 'text'])), 22));
    r++;
  }
  const lastRow = Math.max(4, r - 1);
  if (sheet.footer) {
    body.push(row(r + 1, [cell(`A${r + 1}`, sheet.footer, S.footer)]));
    merges.push(`A${r + 1}:${last}${r + 1}`);
  }

  // قوائم منسدلة وتنبيهات الإدخال
  const validations = [];
  cols.forEach((c, i) => {
    const range = `${colName(i)}4:${colName(i)}${Math.max(lastRow, 4)}`;
    const prompt = c.prompt ? ` showInputMessage="1" promptTitle="${esc(String(c.header).slice(0, 32))}" prompt="${esc(String(c.prompt).slice(0, 250))}"` : '';
    if (c.list?.length) {
      const ref = ctx.addList(c.list);
      validations.push(
        `<dataValidation type="list" allowBlank="1"${prompt} showErrorMessage="1" errorTitle="${esc('قيمة غير موجودة')}" error="${esc(c.listError || 'اختر من القائمة المنسدلة (السهم جنب الخانة).')}" sqref="${range}"><formula1>${ref}</formula1></dataValidation>`
      );
    } else if (c.type === 'number' || c.type === 'money') {
      validations.push(
        `<dataValidation type="decimal" operator="greaterThan" allowBlank="1"${prompt} showErrorMessage="1" errorTitle="${esc('رقم غير صحيح')}" error="${esc(c.numberError || 'اكتب رقم أكبر من صفر (بدون حروف).')}" sqref="${range}"><formula1>0</formula1></dataValidation>`
      );
    } else if (prompt) {
      validations.push(`<dataValidation type="none" allowBlank="1"${prompt} sqref="${range}"/>`);
    }
  });

  const frozen = `<pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A4" sqref="A4"/>`;
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr><tabColor rgb="${COLORS.mint}"/><pageSetUpPr fitToPage="1"/></sheetPr>
<dimension ref="A1:${last}${Math.max(lastRow, 3)}"/>
<sheetViews><sheetView rightToLeft="1" showGridLines="0" zoomScale="110" workbookViewId="0">${frozen}</sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="22"/>
<cols>${cols.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width || 16}" customWidth="1"/>`).join('')}</cols>
<sheetData>${top.join('')}${body.join('')}</sheetData>
${sheet.filter && (sheet.rows || []).length ? `<autoFilter ref="A3:${last}${lastRow}"/>` : ''}
<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>
${validations.length ? `<dataValidations count="${validations.length}">${validations.join('')}</dataValidations>` : ''}
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.6" header="0.3" footer="0.3"/>
<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
<headerFooter><oddFooter>${esc('&C&8فزعة — صفحة &P من &N')}</oddFooter></headerFooter>
${hasLogo ? '<drawing r:id="rId1"/>' : ''}
</worksheet>`;
  return { xml, logo: hasLogo };
}

// ——— ورقة الشرح: خطوات مرقمة + جدول "وش أكتب في كل عمود" ———
function guideSheet(sheet, ctx) {
  const rows = [];
  const merges = [];
  let r = 1;
  const hasLogo = !!ctx.logo && sheet.logo !== false;
  rows.push(row(r, [cell('A1', '', S.band), cell('B1', sheet.title, S.title), cell('C1', '', S.band), cell('D1', '', S.band)], 46));
  merges.push('B1:D1');
  r++;
  if (sheet.subtitle) {
    rows.push(row(r, [cell(`A${r}`, sheet.subtitle, S.subtitle), cell(`B${r}`, '', S.band), cell(`C${r}`, '', S.band), cell(`D${r}`, '', S.band)], 30));
    merges.push(`A${r}:D${r}`);
    r++;
  }
  r++;
  (sheet.steps || []).forEach((text, i) => {
    rows.push(row(r, [cell(`A${r}`, i + 1, S.stepNo), cell(`B${r}`, text, S.stepText)], 30));
    merges.push(`B${r}:D${r}`);
    r++;
    r++; // مسافة بين الخطوات
  });
  if (sheet.table) {
    rows.push(row(r, [cell(`A${r}`, '', S.section), cell(`B${r}`, sheet.table.title, S.section), cell(`C${r}`, '', S.section), cell(`D${r}`, '', S.section)], 28));
    merges.push(`B${r}:D${r}`);
    r++;
    const [h1, h2, h3] = sheet.table.headers;
    rows.push(row(r, [cell(`A${r}`, h1, S.header), cell(`B${r}`, h2, S.header), cell(`C${r}`, '', S.header), cell(`D${r}`, h3, S.header)], 26));
    merges.push(`B${r}:C${r}`);
    r++;
    sheet.table.rows.forEach((values, idx) => {
      const t = idx % 2 ? S.zText : S.text;
      rows.push(row(r, [cell(`A${r}`, values[0], S.keyCell), cell(`B${r}`, values[1], t), cell(`C${r}`, '', t), cell(`D${r}`, values[2], t)], 34));
      merges.push(`B${r}:C${r}`);
      r++;
    });
  }
  if (sheet.footer) {
    r++;
    rows.push(row(r, [cell(`A${r}`, sheet.footer, S.footer)]));
    merges.push(`A${r}:D${r}`);
  }
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr><tabColor rgb="FFFFC53D"/><pageSetUpPr fitToPage="1"/></sheetPr>
<dimension ref="A1:D${r}"/>
<sheetViews><sheetView rightToLeft="1" showGridLines="0" zoomScale="110" workbookViewId="0"/></sheetViews>
<sheetFormatPr defaultRowHeight="22"/>
<cols><col min="1" max="1" width="20" customWidth="1"/><col min="2" max="2" width="30" customWidth="1"/><col min="3" max="3" width="34" customWidth="1"/><col min="4" max="4" width="30" customWidth="1"/></cols>
<sheetData>${rows.join('')}</sheetData>
<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.6" header="0.3" footer="0.3"/>
<pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/>
${hasLogo ? '<drawing r:id="rId1"/>' : ''}
</worksheet>`;
  return { xml, logo: hasLogo };
}

// ورقة القوائم (مخفية): مصدر القوائم المنسدلة
function listsSheet(lists) {
  const maxLen = Math.max(1, ...lists.map((l) => l.length));
  const rows = [];
  for (let r = 0; r < maxLen; r++) {
    rows.push(row(r + 1, lists.map((l, i) => (l[r] != null ? cell(`${colName(i)}${r + 1}`, l[r], 0) : '')).filter(Boolean)));
  }
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetViews><sheetView rightToLeft="1" workbookViewId="0"/></sheetViews>
<sheetData>${rows.join('')}</sheetData>
</worksheet>`;
}

// ——— الشعار ———
let logoCache;
function loadLogo() {
  if (logoCache !== undefined) return logoCache;
  const candidates = [path.join(config.clientDist, 'brand', 'email-logo.png'), path.resolve(config.clientDist, '..', 'public', 'brand', 'email-logo.png')];
  const file = candidates.find((f) => fs.existsSync(f));
  if (!file) return (logoCache = null);
  const buf = fs.readFileSync(file);
  // أبعاد PNG من رأس الملف (IHDR)
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  logoCache = { buf, width, height };
  return logoCache;
}

function drawingXml(logo) {
  const EMU = 9525;
  const h = 40;
  const w = Math.round((logo.width / logo.height) * h);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>${12 * EMU}</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>${10 * EMU}</xdr:rowOff></xdr:from><xdr:ext cx="${w * EMU}" cy="${h * EMU}"/>
<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="Fazaa" descr="فزعة"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>
<xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>
<xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${w * EMU}" cy="${h * EMU}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic>
<xdr:clientData/></xdr:oneCellAnchor>
</xdr:wsDr>`;
}

// ——— ZIP ———
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  if (typeof zlib.crc32 === 'function') return zlib.crc32(buf) >>> 0;
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function zip(files) {
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const locals = [];
  const central = [];
  let offset = 0;
  for (const [name, content] of files) {
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    const deflated = zlib.deflateRawSync(data, { level: 9 });
    const nameBuf = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(time, 10);
    local.writeUInt16LE(date, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(deflated.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, nameBuf, deflated);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0x0800, 8);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt16LE(time, 12);
    cd.writeUInt16LE(date, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(deflated.length, 20);
    cd.writeUInt32LE(data.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt32LE(offset, 42);
    central.push(cd, nameBuf);
    offset += 30 + nameBuf.length + deflated.length;
  }
  const cdBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cdBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cdBuf, end]);
}

/**
 * يبني ملف Excel كامل.
 * sheets: [{ kind: 'table' | 'guide', name, title, subtitle, columns, rows, example, blankRows, zebra, filter, footer, steps, table }]
 */
export function buildWorkbook({ title = 'فزعة', sheets }) {
  const logo = loadLogo();
  const lists = [];
  const LIST_SHEET = 'القوائم';
  const ctx = {
    logo,
    addList(values) {
      lists.push(values.map(String));
      const col = colName(lists.length - 1);
      return `'${LIST_SHEET}'!$${col}$1:$${col}$${Math.max(1, values.length)}`;
    },
  };
  const built = sheets.map((sh) => (sh.kind === 'guide' ? guideSheet(sh, ctx) : tableSheet(sh, ctx)));
  const all = sheets.map((sh, i) => ({ name: String(sh.name).slice(0, 31), xml: built[i].xml, logo: built[i].logo, hidden: false }));
  if (lists.length) all.push({ name: LIST_SHEET, xml: listsSheet(lists), logo: false, hidden: true });

  const files = [];
  const contentTypes = [
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '<Default Extension="xml" ContentType="application/xml"/>',
    '<Default Extension="png" ContentType="image/png"/>',
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>',
    '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>',
  ];
  let drawingNo = 0;
  all.forEach((sh, i) => {
    const n = i + 1;
    contentTypes.push(`<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`);
    files.push([`xl/worksheets/sheet${n}.xml`, sh.xml]);
    if (sh.logo && logo) {
      drawingNo++;
      contentTypes.push(`<Override PartName="/xl/drawings/drawing${drawingNo}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`);
      files.push([`xl/worksheets/_rels/sheet${n}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${drawingNo}.xml"/></Relationships>`]);
      files.push([`xl/drawings/drawing${drawingNo}.xml`, drawingXml(logo)]);
      files.push([`xl/drawings/_rels/drawing${drawingNo}.xml.rels`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/logo.png"/></Relationships>`]);
    }
  });
  if (drawingNo) files.push(['xl/media/logo.png', logo.buf]);

  const created = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  files.unshift(
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${contentTypes.join('')}</Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/></Relationships>`],
    ['docProps/core.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(title)}</dc:title><dc:creator>فزعة</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${created}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${created}</dcterms:modified></cp:coreProperties>`],
    ['docProps/app.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Fazaa</Application></Properties>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView activeTab="0"/></bookViews><sheets>${all
      .map((sh, i) => `<sheet name="${esc(sh.name)}" sheetId="${i + 1}"${sh.hidden ? ' state="hidden"' : ''} r:id="rId${i + 1}"/>`)
      .join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${all
      .map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
      .join('')}<Relationship Id="rId${all.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', stylesXml()]
  );
  return zip(files);
}

/** يرسل الملف للمتصفح كتنزيل باسم عربي */
export function sendWorkbook(res, filename, buffer) {
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="fazaa.xlsx"; filename*=UTF-8''${encodeURIComponent(filename)}`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.send(buffer);
}
