import { config } from '../config.js';
import { escapeHtml } from '../lib/text.js';
import { publicUrl } from '../integrations/storage.js';

// ويدجت صغيرة تحطها الشركة في موقعها الخاص (iframe): شعارها، نجوم تقييمها في فزعة، وزر "اطلب على فزعة".
// صفحة HTML ثابتة بدون أي سكربت — وروابطها تفتح صفحة الشركة في نافذة جديدة.

const star = (fill) =>
  `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3 6.1 20.6l1.3-6.6L2.5 9.4l6.6-.8z" fill="${fill}"/></svg>`;

export function companyWidgetHtml(c, { theme = 'light' } = {}) {
  const dark = theme === 'dark';
  const link = `${config.appUrl}/companies/${encodeURIComponent(c.slug)}?src=widget`;
  const rating = Math.round((c.rating_avg || 0) * 10) / 10;
  const stars = Array.from({ length: 5 }, (_, i) => star(i < Math.round(rating) ? '#ffc53d' : dark ? '#3a4a42' : '#e3eae6')).join('');
  const logo = c.logo ? `<img src="${escapeHtml(publicUrl(c.logo))}" alt="" width="48" height="48">` : `<span class="ph">${escapeHtml(String(c.name).slice(0, 1))}</span>`;
  const reviews = c.rating_count > 0 ? `${rating.toFixed(1)} · ${c.rating_count} تقييم موثّق` : 'شركة موثّقة في فزعة';
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(c.name)} على فزعة</title>
<style>
*{box-sizing:border-box;margin:0}
html,body{background:transparent;font-family:Rubik,Tahoma,Arial,sans-serif}
a.card{display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:20px;text-decoration:none;color:${dark ? '#eef6f1' : '#1f2a24'};background:${dark ? '#16211c' : '#ffffff'};border:1px solid ${dark ? '#26352d' : '#e3eae6'};box-shadow:0 6px 20px -12px rgb(12 40 30/.35);max-width:420px}
a.card:hover{border-color:#6b9071}
img,.ph{width:48px;height:48px;border-radius:14px;object-fit:cover;flex-shrink:0}
.ph{display:flex;align-items:center;justify-content:center;background:#e3eed4;color:#375534;font-weight:800;font-size:20px}
.body{min-width:0;flex:1}
.name{font-weight:800;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.stars{display:flex;align-items:center;gap:1px;margin-top:3px}
.meta{font-size:12px;color:${dark ? '#9fb2a7' : '#5f6b62'};margin-inline-start:6px}
.cta{flex-shrink:0;background:#375534;color:#fff;font-weight:700;font-size:13px;padding:9px 14px;border-radius:999px;white-space:nowrap}
.by{font-size:10.5px;color:${dark ? '#7f938a' : '#8a968e'};margin-top:4px}
.by b{color:#375534}
</style></head><body>
<a class="card" href="${escapeHtml(link)}" target="_blank" rel="noopener">
${logo}
<span class="body"><span class="name">${escapeHtml(c.name)}</span><span class="stars">${stars}<span class="meta">${escapeHtml(reviews)}</span></span><span class="by">على <b>فزعة</b> ⚡</span></span>
<span class="cta">اطلب على فزعة</span>
</a></body></html>`;
}
