import { Router } from 'express';
import { sql, one } from '../db/index.js';
import { HttpError, notFound, forbidden } from '../lib/errors.js';
import { validate, z, zText, zOptText, optional, zId, zPage } from '../lib/validation.js';
import { audit } from '../lib/audit.js';
import { toSar } from '../lib/money.js';
import { requireAuth, requireVerifiedEmail } from '../middleware/auth.js';
import { limits } from '../middleware/security.js';
import { maskAbuse } from '../services/moderation.js';
import { maskName } from '../services/companies.js';
import { notify } from '../services/notifications.js';
import { listingCard, listingSelect, publicListingWhere, assertNoContactInfo, assertCanBuy } from '../services/market.js';

/*
  "مطلوب" في فزعة ماركت: المشتري يكتب وش يبي (مثل: "أبي حديد تسليح 12 ملم، 3 طن، بحدود 9000")
  والبائعين يعرضون عليه إعلاناتهم، ويوصله إشعار أول ما ينزل إعلان يطابق طلبه — كله تلقائي.
  ما يظهر أي رقم أو بيانات تواصل: التواصل يكون من صفحة الإعلان نفسها.
*/
const r = Router();
const SIZE = 20;
const MAX_OPEN = 5;

const wantedView = (w, { mine = false } = {}) => ({
  id: w.id,
  title: w.title,
  details: w.details,
  quantity: w.quantity,
  budget: w.budget_halalas != null ? toSar(w.budget_halalas) : null,
  categoryId: w.category_id,
  cityId: w.city_id,
  status: w.status === 'open' && new Date(w.expires_at) < new Date() ? 'expired' : w.status,
  by: maskName(w.user_name || ''),
  offers: w.offers ?? 0,
  mine,
  expiresAt: w.expires_at,
  createdAt: w.created_at,
});

const listQuery = z.object({ category: optional(zId), city: optional(zId), page: zPage });
r.get('/', limits.search, validate({ query: listQuery }), async (req, res) => {
  const { category, city, page } = req.v.query;
  const cats = category ? (await sql`SELECT id FROM market_categories WHERE id = ${category} OR parent_id = ${category}`).map((x) => x.id) : null;
  const where = sql`w.status = 'open' AND w.expires_at > now() ${cats ? sql`AND w.category_id IN ${sql(cats.length ? cats : [0])}` : sql``} ${city ? sql`AND w.city_id = ${city}` : sql``}`;
  const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM market_wanted w WHERE ${where}`;
  const rows = await sql`
    SELECT w.*, u.name AS user_name, (SELECT COUNT(*)::int FROM market_wanted_offers o WHERE o.wanted_id = w.id) AS offers
    FROM market_wanted w JOIN users u ON u.id = w.user_id
    WHERE ${where} ORDER BY w.created_at DESC LIMIT ${SIZE} OFFSET ${(page - 1) * SIZE}`;
  res.json({ total: n, page, pageSize: SIZE, items: rows.map((w) => wantedView(w, { mine: w.user_id === req.user?.id })) });
});

r.get('/mine', requireAuth, async (req, res) => {
  const rows = await sql`
    SELECT w.*, u.name AS user_name, (SELECT COUNT(*)::int FROM market_wanted_offers o WHERE o.wanted_id = w.id) AS offers
    FROM market_wanted w JOIN users u ON u.id = w.user_id
    WHERE w.user_id = ${req.user.id} AND w.status <> 'removed' ORDER BY w.created_at DESC LIMIT 50`;
  res.json({ items: rows.map((w) => wantedView(w, { mine: true })) });
});

r.get('/:id', validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const w = await one(sql`
    SELECT w.*, u.name AS user_name, (SELECT COUNT(*)::int FROM market_wanted_offers o WHERE o.wanted_id = w.id) AS offers
    FROM market_wanted w JOIN users u ON u.id = w.user_id WHERE w.id = ${req.v.params.id} AND w.status <> 'removed'`);
  if (!w) throw notFound();
  const mine = w.user_id === req.user?.id;
  // العروض تظهر لصاحب الطلب بس (والبائع يشوف عروضه هو)
  const company = req.user?.role === 'company' ? await one(sql`SELECT id FROM companies WHERE owner_id = ${req.user.id}`) : null;
  const offers =
    mine || company
      ? await sql`
          SELECT ${listingSelect(sql)}, o.note AS offer_note, o.created_at AS offered_at
          FROM market_wanted_offers o JOIN market_listings l ON l.id = o.listing_id JOIN companies co ON co.id = l.company_id
          WHERE o.wanted_id = ${w.id} AND ${publicListingWhere(sql)} ${mine ? sql`` : sql`AND o.company_id = ${company.id}`}
          ORDER BY o.created_at DESC`
      : [];
  // البائع: إعلاناته المنشورة اللي يقدر يعرضها
  const myListings =
    company && !mine && w.status === 'open'
      ? await sql`
          SELECT ${listingSelect(sql)} FROM market_listings l JOIN companies co ON co.id = l.company_id
          WHERE l.company_id = ${company.id} AND ${publicListingWhere(sql)}
            AND NOT EXISTS (SELECT 1 FROM market_wanted_offers o WHERE o.wanted_id = ${w.id} AND o.listing_id = l.id)
          ORDER BY (l.category_id = ${w.category_id}) DESC, l.published_at DESC LIMIT 30`
      : [];
  res.json({
    wanted: wantedView(w, { mine }),
    offers: offers.map((x) => ({ ...listingCard(x), note: x.offer_note, offeredAt: x.offered_at })),
    myListings: myListings.map((x) => listingCard(x)),
  });
});

const createSchema = z.object({
  title: zText(4, 120),
  details: zOptText(1000),
  quantity: zOptText(60),
  budget: optional(z.coerce.number().positive().max(10_000_000)),
  categoryId: zId,
  cityId: zId,
});
r.post('/', requireAuth, requireVerifiedEmail, limits.write, validate({ body: createSchema }), async (req, res) => {
  const b = req.v.body;
  // نفس قواعد باقي السوق: المشتري الموقوف ما ينشر، وما فيه أرقام ولا روابط تواصل (تفتح باب تجاوز العمولة وسبام عام)
  await assertCanBuy(req.user);
  assertNoContactInfo({ title: b.title, details: b.details, quantity: b.quantity });
  if (!(await one(sql`SELECT 1 FROM market_categories WHERE id = ${b.categoryId}`))) throw new HttpError(422, 'validation_failed', { fields: { categoryId: 'invalid' } });
  if (!(await one(sql`SELECT 1 FROM cities WHERE id = ${b.cityId} AND is_active`))) throw new HttpError(422, 'validation_failed', { fields: { cityId: 'invalid' } });
  // قفل لكل مستخدم: طلبات متزامنة كانت كلها تعدّ نفس العدد وتتجاوز الحد
  const w = await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(73215701, ${req.user.id})`;
    const [{ n }] = await tx`SELECT COUNT(*)::int AS n FROM market_wanted WHERE user_id = ${req.user.id} AND status = 'open' AND expires_at > now()`;
    if (n >= MAX_OPEN) throw new HttpError(409, 'too_many_wanted');
    const [row] = await tx`
      INSERT INTO market_wanted (user_id, category_id, city_id, title, details, quantity, budget_halalas)
      VALUES (${req.user.id}, ${b.categoryId}, ${b.cityId}, ${maskAbuse(b.title).text}, ${b.details ? maskAbuse(b.details).text : null},
              ${b.quantity ?? null}, ${b.budget ? Math.round(b.budget * 100) : null})
      RETURNING *`;
    return row;
  });
  await audit(req, 'market.wanted_created', { targetType: 'market_wanted', targetId: w.id });
  res.status(201).json({ wanted: wantedView({ ...w, user_name: req.user.name }, { mine: true }) });
});

r.post('/:id/close', requireAuth, limits.write, validate({ params: z.object({ id: zId }) }), async (req, res) => {
  const [w] = await sql`UPDATE market_wanted SET status = 'closed', updated_at = now() WHERE id = ${req.v.params.id} AND user_id = ${req.user.id} AND status = 'open' RETURNING id`;
  if (!w) throw notFound();
  res.json({ ok: true });
});

// البائع يعرض إعلان من إعلاناته على الطلب
r.post(
  '/:id/offers',
  requireAuth,
  requireVerifiedEmail,
  limits.write,
  validate({ params: z.object({ id: zId }), body: z.object({ listingId: zId, note: zOptText(300) }) }),
  async (req, res) => {
    if (req.user.role !== 'company') throw forbidden();
    const company = await one(sql`SELECT id, name FROM companies WHERE owner_id = ${req.user.id}`);
    if (!company) throw forbidden();
    const w = await one(sql`SELECT * FROM market_wanted WHERE id = ${req.v.params.id} AND status = 'open' AND expires_at > now()`);
    if (!w) throw notFound();
    if (w.user_id === req.user.id) throw forbidden();
    assertNoContactInfo({ note: req.v.body.note });
    const listing = await one(sql`
      SELECT l.id, l.title FROM market_listings l JOIN companies co ON co.id = l.company_id
      WHERE l.id = ${req.v.body.listingId} AND l.company_id = ${company.id} AND ${publicListingWhere(sql)}`);
    if (!listing) throw new HttpError(422, 'validation_failed', { fields: { listingId: 'invalid' } });
    const o = await sql.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(73215702, ${company.id})`;
      const [{ n }] = await tx`SELECT COUNT(*)::int AS n FROM market_wanted_offers WHERE wanted_id = ${w.id} AND company_id = ${company.id}`;
      if (n >= 3) throw new HttpError(409, 'too_many_offers');
      const [row] = await tx`
        INSERT INTO market_wanted_offers (wanted_id, listing_id, company_id, note)
        VALUES (${w.id}, ${listing.id}, ${company.id}, ${req.v.body.note ? maskAbuse(req.v.body.note).text : null})
        ON CONFLICT (wanted_id, listing_id) DO NOTHING RETURNING id`;
      return row;
    });
    if (o) await notify(w.user_id, 'market_wanted_offer', { title: w.title, company: company.name }, `/market/wanted/${w.id}`, { email: true });
    res.status(201).json({ ok: true });
  }
);

export default r;

/** المهمة: إعلانات جديدة تطابق "مطلوب" (نفس التصنيف والمدينة وبحدود الميزانية) + قفل المنتهية */
export async function runWantedJobs({ limit = 200 } = {}) {
  await sql`UPDATE market_wanted SET status = 'closed', updated_at = now() WHERE status = 'open' AND expires_at < now()`;
  const open = await sql`
    SELECT w.*, mc.slug AS category_slug, ci.slug AS city_slug FROM market_wanted w
    JOIN market_categories mc ON mc.id = w.category_id JOIN cities ci ON ci.id = w.city_id
    WHERE w.status = 'open' ORDER BY w.matched_at LIMIT ${limit}`;
  let notified = 0;
  for (const w of open) {
    const [{ n }] = await sql`
      SELECT COUNT(*)::int AS n FROM market_listings l JOIN companies co ON co.id = l.company_id
      WHERE ${publicListingWhere(sql)} AND l.published_at > ${w.matched_at} AND l.city_id = ${w.city_id}
        AND l.category_id IN (SELECT id FROM market_categories WHERE id = ${w.category_id} OR parent_id = ${w.category_id})
        AND (${w.budget_halalas}::bigint IS NULL OR l.unit_price_halalas <= ${w.budget_halalas})
        AND co.owner_id <> ${w.user_id}`;
    await sql`UPDATE market_wanted SET matched_at = now() WHERE id = ${w.id}`;
    if (n > 0) {
      await notify(w.user_id, 'market_wanted_match', { title: w.title, count: n }, `/market/search?category=${w.category_slug}&city=${w.city_slug}`, {}).catch(() => {});
      notified++;
    }
  }
  return { wantedMatched: notified };
}
