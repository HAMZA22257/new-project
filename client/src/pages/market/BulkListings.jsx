import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Loader2, Upload, XCircle } from 'lucide-react';
import { Alert, Button, ErrorAlert, cx } from '../../components/ui.jsx';
import { useI18n } from '../../lib/i18n.jsx';
import { useCatalog, normalize } from '../../lib/catalog.js';
import { post } from '../../lib/api.js';
import { errorMessage } from '../../lib/messages.js';
import { useMarketMeta, UNIT_LABELS, CONDITION_LABELS } from '../../lib/market.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

export const MAX_ROWS = 50;

// أعمدة القالب (بالعربي) — نقبل كمان الأسماء الإنجليزية
export const COLUMNS = [
  ['title', 'العنوان', 'Title'],
  ['category', 'التصنيف', 'Category'],
  ['material', 'المادة', 'Material'],
  ['condition', 'الحالة', 'Condition'],
  ['unit', 'الوحدة', 'Unit'],
  ['quantity', 'الكمية', 'Quantity'],
  ['minOrderQty', 'أقل كمية للطلب', 'Minimum order'],
  ['unitPrice', 'سعر الوحدة', 'Unit price'],
  ['city', 'المدينة', 'City'],
  ['description', 'الوصف', 'Description'],
  ['delivery', 'توصيل', 'Delivery'],
  ['pickup', 'استلام', 'Pickup'],
  ['pickupAddress', 'عنوان الاستلام', 'Pickup address'],
  ['negotiable', 'قابل للتفاوض', 'Negotiable'],
];
const YES = new Set(['نعم', 'اي', 'ايه', 'ايوه', 'صح', 'yes', 'y', 'true', '1', '✓']);
const yes = (v) => YES.has(normalize(String(v ?? '')).trim());
const num = (v) => {
  const n = Number(String(v ?? '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/٫/g, '.').replace(/[,٬\s]/g, ''));
  return Number.isFinite(n) ? n : NaN;
};

/** يقرأ CSV بسيط (يدعم الخانات بين علامتي تنصيص) */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',' || ch === ';' || ch === '\t') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}

const cellText = (v) => String(v ?? '').trim();
const isBlank = (r) => !r || r.every((c) => !cellText(c));
const headerName = (h) => normalize(cellText(h).replace(/\s*\*+\s*$/, ''));

/**
 * يحوّل صفوف الجدول لإعلانات جاهزة للإرسال، مع أخطاء كل صف.
 * قالب فزعة فيه شريط عنوان فوق، فنلقى صف أسماء الأعمدة بأنفسنا (أول صف فيه "العنوان")،
 * ونتجاهل صف المثال الأصفر ("مثال: ...") والصفوف الفاضية.
 */
export function mapRows(rows, { categories, cities }) {
  if (!rows.length) return [];
  const titleNames = [normalize('العنوان'), normalize('Title')];
  let headerAt = rows.slice(0, 10).findIndex((r) => (r || []).some((h) => titleNames.includes(headerName(h))));
  if (headerAt < 0) headerAt = 0;
  const header = rows[headerAt].map(headerName);
  const index = Object.fromEntries(
    COLUMNS.map(([key, ar, en]) => [key, header.findIndex((h) => h === normalize(ar) || h === normalize(en))])
  );
  const cats = categories.flatMap((c) => (c.children.length ? c.children.map((ch) => ({ ...ch, parent: c })) : [c]));
  const findCat = (v) => {
    const n = normalize(String(v ?? ''));
    return n ? cats.find((c) => normalize(c.nameAr) === n || normalize(c.nameEn) === n) || cats.find((c) => normalize(c.nameAr).includes(n)) : null;
  };
  const findCity = (v) => {
    const n = normalize(String(v ?? ''));
    return n ? cities.find((c) => normalize(c.nameAr) === n || normalize(c.nameEn) === n) : null;
  };
  const findIn = (labels, v) => {
    const n = normalize(String(v ?? ''));
    return Object.entries(labels).find(([key, [ar, en]]) => n && (key === n || normalize(ar) === n || normalize(en) === n || normalize(ar).includes(n)))?.[0] || null;
  };

  const all = rows
    .map((r, i) => ({ r, line: i + 1 }))
    .slice(headerAt + 1)
    .filter(({ r }) => !isBlank(r) && !/^(مثال|example)\s*[:：]/i.test(cellText(r[index.title] ?? r[0])));
  const out = all.slice(0, MAX_ROWS).map(toRow);
  out.dropped = Math.max(0, all.length - MAX_ROWS); // الصفوف الزايدة عن الحد: نقولها للبائع بدل ما تختفي بصمت
  return out;
  function toRow({ r, line }) {
    const get = (key) => (index[key] >= 0 ? r[index[key]] : '');
    const errors = [];
    const cat = findCat(get('category'));
    const city = findCity(get('city'));
    const condition = findIn(CONDITION_LABELS, get('condition') || 'new');
    const unit = findIn(UNIT_LABELS, get('unit'));
    const quantity = num(get('quantity'));
    const minOrderQty = String(get('minOrderQty') ?? '').trim() ? num(get('minOrderQty')) : 1;
    const unitPrice = num(get('unitPrice'));
    const title = String(get('title') ?? '').trim();
    const delivery = yes(get('delivery'));
    const pickup = String(get('pickup') ?? '').trim() ? yes(get('pickup')) : !delivery;
    if (title.length < 4) errors.push(['العنوان قصير (4 حروف على الأقل)', 'Title is too short']);
    if (!cat) errors.push(['التصنيف مو معروف', 'Unknown category']);
    if (!city) errors.push(['المدينة مو معروفة', 'Unknown city']);
    if (!unit) errors.push(['الوحدة مو معروفة', 'Unknown unit']);
    if (!condition) errors.push(['الحالة مو معروفة', 'Unknown condition']);
    if (!(quantity > 0)) errors.push(['الكمية لازم رقم أكبر من صفر', 'Quantity must be a positive number']);
    if (!(unitPrice > 0)) errors.push(['السعر لازم رقم أكبر من صفر', 'Price must be a positive number']);
    if (!(minOrderQty > 0) || minOrderQty > quantity) errors.push(['أقل كمية للطلب غلط', 'Invalid minimum order']);
    return {
      row: line,
      errors,
      label: { category: cat ? cat.nameAr : String(get('category') ?? ''), city: city ? city.nameAr : String(get('city') ?? '') },
      body: {
        title,
        categoryId: cat?.id,
        material: String(get('material') ?? '').trim() || undefined,
        description: String(get('description') ?? '').trim(),
        condition: condition || 'new',
        unit,
        quantity,
        minOrderQty,
        unitPrice,
        priceNegotiable: yes(get('negotiable')),
        vatIncluded: true,
        cityId: city?.id,
        pickupAvailable: pickup,
        deliveryAvailable: delivery,
        pickupAddress: String(get('pickupAddress') ?? '').trim() || undefined,
        specs: [],
      },
    };
  }
}

// قالب Excel بهوية فزعة من الخادم: قوائم منسدلة جاهزة (التصنيف، الوحدة، المدينة...) وورقة "طريقة التعبئة"
const TEMPLATE_URL = '/api/market/seller/template.xlsx';

/** رفع إعلانات الماركت بالجملة من ملف Excel أو CSV — تنحفظ كمسودات، وبعدها تضيف الصور وترسلها */
export default function BulkListings() {
  const { tr, locale } = useI18n();
  const { categories } = useMarketMeta();
  const { cities } = useCatalog();
  const qc = useQueryClient();
  usePageTitle(tr('رفع إعلانات بالجملة', 'Bulk upload'));
  const [rows, setRows] = useState(null);
  const [fileName, setFileName] = useState('');
  const [reading, setReading] = useState(false);
  const [error, setError] = useState(null);
  const [results, setResults] = useState({});
  const [running, setRunning] = useState(false);
  const valid = useMemo(() => (rows || []).filter((r) => !r.errors.length), [rows]);

  async function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setResults({});
    setReading(true);
    setFileName(file.name);
    try {
      let data;
      if (/\.csv$/i.test(file.name) || file.type === 'text/csv') data = parseCsv(await file.text());
      else {
        const { readSheet } = await import('read-excel-file/browser');
        data = await readSheet(file);
      }
      const mapped = mapRows(data, { categories, cities });
      if (!mapped.length) throw new Error('empty');
      setRows(mapped);
    } catch {
      setRows(null);
      setError({ message: tr('ما قدرنا نقرأ الملف. استخدم القالب (Excel أو CSV) وتأكد إن أول صف فيه أسماء الأعمدة.', 'Could not read the file. Use the template and keep the column names in the first row.') });
    } finally {
      setReading(false);
    }
  }

  async function createAll() {
    setRunning(true);
    for (const r of valid) {
      if (results[r.row]?.ok) continue;
      try {
        const res = await post('/market/seller/listings', r.body);
        setResults((s) => ({ ...s, [r.row]: { ok: true, id: res.listing.id } }));
      } catch (err) {
        setResults((s) => ({ ...s, [r.row]: { ok: false, message: errorMessage(err, locale) } }));
      }
    }
    qc.invalidateQueries({ queryKey: ['market-seller-listings'] });
    setRunning(false);
  }
  const done = Object.values(results).filter((x) => x.ok).length;

  return (
    <div className="space-y-5">
      <section className="panel p-5 sm:p-7">
        <div className="flex flex-wrap items-start gap-4">
          <span className="market-icon size-12"><FileSpreadsheet className="size-6" /></span>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold">{tr('ارفع إعلاناتك من ملف Excel', 'Upload listings from Excel')}</h2>
            <p className="mt-1 text-[0.9375rem] text-slate-600">{tr(`حمّل القالب، عبّيه (لين ${MAX_ROWS} مادة في الملف)، وارفعه. الإعلانات تنحفظ كمسودات، وبعدها تضيف صورها وترسلها للنشر من "إعلاناتي".`, `Download the template, fill up to ${MAX_ROWS} items, and upload it. Listings are saved as drafts; add photos and submit them from “My listings”.`)}</p>
            <ul className="mt-3 grid gap-1.5 text-sm text-slate-600 sm:grid-cols-3">
              <li className="flex items-center gap-1.5"><CheckCircle2 className="size-4 text-brand-600" /> {tr('التصنيف والمدينة والوحدة تختارها من قائمة', 'Pick category, city and unit from a list')}</li>
              <li className="flex items-center gap-1.5"><CheckCircle2 className="size-4 text-brand-600" /> {tr('فيه صف مثال يوضح لك كل خانة', 'An example row shows each column')}</li>
              <li className="flex items-center gap-1.5"><CheckCircle2 className="size-4 text-brand-600" /> {tr('ورقة شرح بالخطوات داخل الملف', 'A step-by-step guide sheet inside')}</li>
            </ul>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button variant="secondary" href={TEMPLATE_URL} download="قالب-إعلانات-فزعة-ماركت.xlsx"><Download className="size-4.5" /> {tr('حمّل قالب Excel', 'Download the Excel template')}</Button>
          <label className={cx('inline-flex h-11 cursor-pointer items-center gap-2 rounded-full bg-brand-600 px-5 font-semibold text-white transition hover:bg-brand-700', (reading || running) && 'pointer-events-none opacity-70')}>
            {reading ? <Loader2 className="size-4.5 animate-spin" /> : <Upload className="size-4.5" />} {tr('ارفع الملف (xlsx أو csv)', 'Upload file (xlsx or csv)')}
            <input type="file" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" className="sr-only" onChange={onFile} />
          </label>
        </div>
        <ErrorAlert error={error} className="mt-4" />
      </section>

      {rows && (
        <section className="panel overflow-hidden">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] px-5 py-4">
            <div>
              <h3 className="font-bold">{fileName}</h3>
              <p className="text-sm text-slate-500">
                {tr(`${rows.length} صف — ${valid.length} جاهز`, `${rows.length} rows — ${valid.length} ready`)}
                {rows.length - valid.length > 0 && tr(` و${rows.length - valid.length} يحتاج تعديل`, `, ${rows.length - valid.length} need fixes`)}
                {rows.dropped > 0 && <span className="font-semibold text-amber-700">{tr(` — تجاهلنا ${rows.dropped} صف زايد عن ${MAX_ROWS}، ارفعها في ملف ثاني`, ` — ${rows.dropped} rows over ${MAX_ROWS} were ignored; upload them in another file`)}</span>}
              </p>
            </div>
            <Button onClick={createAll} loading={running} disabled={!valid.length || done === valid.length}>
              {done === valid.length && done > 0 ? tr('انحفظت كلها', 'All saved') : tr(`احفظ ${valid.length} كمسودات`, `Save ${valid.length} as drafts`)}
            </Button>
          </header>
          {done > 0 && (
            <Alert tone="success" className="m-4">
              {tr(`انحفظ ${done} إعلان كمسودة. أضف الصور وأرسلها من `, `${done} drafts saved. Add photos and submit them from `)}
              <Link to="/market/seller/listings" className="link">{tr('إعلاناتي', 'My listings')}</Link>.
            </Alert>
          )}
          <div className="overflow-x-auto" tabIndex={0}>
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 text-start font-semibold">#</th>
                  <th className="px-4 py-2.5 text-start font-semibold">{tr('العنوان', 'Title')}</th>
                  <th className="px-4 py-2.5 text-start font-semibold">{tr('التصنيف', 'Category')}</th>
                  <th className="px-4 py-2.5 text-start font-semibold">{tr('الكمية والسعر', 'Qty & price')}</th>
                  <th className="px-4 py-2.5 text-start font-semibold">{tr('الحالة', 'Status')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--line)]">
                {rows.map((r) => {
                  const res = results[r.row];
                  return (
                    <tr key={r.row} className={cx(r.errors.length && 'bg-amber-50/50')}>
                      <td className="px-4 py-3 tabular-nums text-slate-500">{r.row}</td>
                      <td className="px-4 py-3 font-semibold">{r.body.title || '—'}</td>
                      <td className="px-4 py-3 text-slate-600">{r.label.category || '—'} · {r.label.city || '—'}</td>
                      <td className="px-4 py-3 tabular-nums text-slate-600">{Number.isFinite(r.body.quantity) ? r.body.quantity : '—'} {r.body.unit ? UNIT_LABELS[r.body.unit][0] : ''} × {Number.isFinite(r.body.unitPrice) ? r.body.unitPrice : '—'}</td>
                      <td className="px-4 py-3">
                        {res?.ok ? (
                          <Link to={`/market/seller/listings/${res.id}`} className="inline-flex items-center gap-1 font-semibold text-emerald-700"><CheckCircle2 className="size-4" /> {tr('انحفظ — أضف الصور', 'Saved — add photos')}</Link>
                        ) : res && !res.ok ? (
                          <span className="inline-flex items-center gap-1 text-red-700"><XCircle className="size-4" /> {res.message}</span>
                        ) : r.errors.length ? (
                          <span className="inline-flex items-start gap-1 text-amber-800"><AlertTriangle className="mt-0.5 size-4 shrink-0" /> {r.errors.map((e) => tr(e[0], e[1])).join(tr('، ', ', '))}</span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="size-4" /> {tr('جاهز', 'Ready')}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
