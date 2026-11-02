import { sql } from '../db/index.js';
import { aiStatus, askClaudeJson, backgroundPace, pause } from '../integrations/claude.js';

/*
  ترجمة تلقائية لوصف الشركات والإعلانات (إنجليزي + أردو) — للزوار اللي اختاروا لغة ثانية.
  تشتغل بس لو مفتاح الذكاء الاصطناعي موجود، وتترجم اللي تغيّر بس (هاش النص).
*/
const SYSTEM = `You translate texts from a Saudi services marketplace (company profiles and product listings) into natural English and Urdu (Urdu script).
The source is usually Arabic, often Saudi dialect. Keep names, numbers, prices, units and brand names as they are. Do not add or remove information,
do not add contact details, and keep line breaks. If the source is already English, keep it for English and translate it to Urdu.`;
const TEXT_SCHEMA = { type: 'object', properties: { en: { type: 'string' }, ur: { type: 'string' } }, required: ['en', 'ur'], additionalProperties: false };
const LISTING_SCHEMA = {
  type: 'object',
  properties: { titleEn: { type: 'string' }, titleUr: { type: 'string' }, descriptionEn: { type: 'string' }, descriptionUr: { type: 'string' } },
  required: ['titleEn', 'titleUr', 'descriptionEn', 'descriptionUr'],
  additionalProperties: false,
};
const clip = (s, n) => String(s || '').slice(0, n);

export async function runTranslationJobs({ limit = 15 } = {}) {
  if (!aiStatus().configured) return { translated: 0 };
  const pace = backgroundPace(limit);
  limit = pace.limit;
  let translated = 0;
  const companies = await sql`
    SELECT id, description, md5(description) AS h FROM companies
    WHERE status = 'verified' AND description <> '' AND tr_hash IS DISTINCT FROM md5(description)
    ORDER BY updated_at DESC LIMIT ${limit}`;
  for (const c of companies) {
    await pause(translated && pace.gapMs);
    const out = await askClaudeJson({ system: SYSTEM, content: `Translate this company description:\n\n${c.description}`, schema: TEXT_SCHEMA, maxTokens: 4096 });
    if (!out) break; // ما فيه اتصال/حد: نوقف ونرجع الدورة الجاية
    await sql`UPDATE companies SET description_en = ${clip(out.en, 8000)}, description_ur = ${clip(out.ur, 8000)}, tr_hash = ${c.h} WHERE id = ${c.id} AND md5(description) = ${c.h}`;
    translated++;
  }
  const listings = await sql`
    SELECT id, title, description, md5(title || '|' || description) AS h FROM market_listings
    WHERE status = 'published' AND tr_hash IS DISTINCT FROM md5(title || '|' || description)
    ORDER BY published_at DESC LIMIT ${limit}`;
  for (const l of listings) {
    await pause(translated && pace.gapMs);
    const out = await askClaudeJson({ system: SYSTEM, content: `Translate this listing.\nTitle: ${l.title}\nDescription:\n${l.description || ''}`, schema: LISTING_SCHEMA, maxTokens: 4096 });
    if (!out) break;
    await sql`
      UPDATE market_listings SET title_en = ${clip(out.titleEn, 240)}, title_ur = ${clip(out.titleUr, 240)},
        description_en = ${clip(out.descriptionEn, 8000)}, description_ur = ${clip(out.descriptionUr, 8000)}, tr_hash = ${l.h}
      WHERE id = ${l.id} AND md5(title || '|' || description) = ${l.h}`;
    translated++;
  }
  return { translated };
}
