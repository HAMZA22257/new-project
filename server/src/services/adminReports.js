import { sql } from '../db/index.js';
import { buildWorkbook } from '../lib/xlsx.js';

// لوحة الإدارة: نمو أسبوعي (آخر 12 أسبوع)، وتصدير الجداول لملفات Excel بهوية فزعة

export async function weeklyInsights(weeks = 12) {
  const rows = await sql`
    WITH w AS (
      SELECT generate_series(date_trunc('week', now()) - make_interval(weeks => ${weeks - 1}), date_trunc('week', now()), interval '1 week') AS s
    )
    SELECT to_char(w.s, 'YYYY-MM-DD') AS week,
      (SELECT COUNT(*) FROM users u WHERE u.role = 'customer' AND u.created_at >= w.s AND u.created_at < w.s + interval '1 week')::int AS customers,
      (SELECT COUNT(*) FROM companies c WHERE c.created_at >= w.s AND c.created_at < w.s + interval '1 week')::int AS companies,
      (SELECT COUNT(*) FROM companies c WHERE c.verified_at >= w.s AND c.verified_at < w.s + interval '1 week')::int AS verified,
      (SELECT COUNT(*) FROM service_requests r WHERE r.created_at >= w.s AND r.created_at < w.s + interval '1 week')::int AS requests,
      (SELECT COUNT(*) FROM service_requests r WHERE r.completed_at >= w.s AND r.completed_at < w.s + interval '1 week')::int AS completed,
      (SELECT COUNT(*) FROM payments p WHERE p.status = 'paid' AND p.amount_halalas > 0 AND p.paid_at >= w.s AND p.paid_at < w.s + interval '1 week')::int AS subscriptions,
      (SELECT COALESCE(SUM(p.amount_halalas), 0) FROM payments p WHERE p.status = 'paid' AND NOT p.test_mode AND p.paid_at >= w.s AND p.paid_at < w.s + interval '1 week')::bigint AS revenue,
      (SELECT COUNT(*) FROM market_orders o WHERE o.paid_at >= w.s AND o.paid_at < w.s + interval '1 week')::int AS market_orders,
      (SELECT COALESCE(SUM(o.total_halalas), 0) FROM market_orders o WHERE o.paid_at >= w.s AND o.paid_at < w.s + interval '1 week')::bigint AS market_gmv
    FROM w ORDER BY w.s`;
  return rows.map((r) => ({
    week: r.week,
    customers: r.customers,
    companies: r.companies,
    verified: r.verified,
    requests: r.requests,
    completed: r.completed,
    subscriptions: r.subscriptions,
    revenue: Number(r.revenue) / 100,
    marketOrders: r.market_orders,
    marketGmv: Number(r.market_gmv) / 100,
  }));
}

const STATUS_AR = {
  draft: 'مسودة', submitted: 'بانتظار المطابقة', under_review: 'قيد المراجعة', verified: 'موثّقة', rejected: 'تحتاج تعديلات', suspended: 'معلّقة',
  new: 'جديد', accepted: 'مقبول', in_progress: 'قيد التنفيذ', completed: 'مكتمل', cancelled: 'ملغي',
  published: 'منشور', hidden: 'مخفي', paid: 'مدفوع', pending: 'معلّق', failed: 'فشل', expired: 'منتهي', refunded: 'مسترد',
  active: 'نشط', deleted: 'محذوف',
  inquiry: 'استفسار', order_created: 'بانتظار الدفع', payment_pending: 'دفع قيد التنفيذ', processing: 'قيد التجهيز', ready: 'جاهز',
  delivered: 'تم التسليم', paid_out: 'تم تحويل المستحق', disputed: 'نزاع',
};
const st = (s) => STATUS_AR[s] || s;
const sar = (h) => (h == null ? null : Number(h) / 100);
const LIMIT = 10_000;

const EXPORTS = {
  companies: {
    title: 'الشركات',
    columns: [
      { header: 'الاسم', width: 30 }, { header: 'السجل التجاري', width: 14 }, { header: 'الحالة', width: 14 }, { header: 'المدينة', width: 14 },
      { header: 'الجوال', width: 16 }, { header: 'الإيميل', width: 26 }, { header: 'الباقة', width: 9 }, { header: 'التقييم', width: 9, type: 'number' },
      { header: 'عدد التقييمات', width: 12, type: 'number' }, { header: 'طلبات مكتملة', width: 12, type: 'number' }, { header: 'تاريخ التسجيل', width: 14, type: 'date' },
      { header: 'تاريخ التوثيق', width: 14, type: 'date' },
    ],
    rows: async () =>
      (await sql`
        SELECT c.*, ci.name_ar AS city_ar, u.email AS owner_email FROM companies c LEFT JOIN cities ci ON ci.id = c.city_id JOIN users u ON u.id = c.owner_id
        ORDER BY c.created_at DESC LIMIT ${LIMIT}`).map((c) => [
        c.name, c.cr_number, st(c.status), c.city_ar, c.phone, c.email || c.owner_email, c.plan === 'pro' ? 'Pro' : 'مجانية', Number(c.rating_avg) || null,
        c.rating_count, c.completed_count, c.created_at, c.verified_at,
      ]),
  },
  customers: {
    title: 'العملاء',
    columns: [{ header: 'الاسم', width: 26 }, { header: 'الإيميل', width: 30 }, { header: 'الجوال', width: 16 }, { header: 'الحالة', width: 10 }, { header: 'عدد الطلبات', width: 12, type: 'number' }, { header: 'تاريخ التسجيل', width: 14, type: 'date' }, { header: 'آخر دخول', width: 14, type: 'date' }],
    rows: async () =>
      (await sql`
        SELECT u.*, (SELECT COUNT(*) FROM service_requests r WHERE r.customer_id = u.id)::int AS requests FROM users u
        WHERE u.role = 'customer' AND u.status <> 'deleted' ORDER BY u.created_at DESC LIMIT ${LIMIT}`).map((u) => [u.name, u.email, u.phone, st(u.status), u.requests, u.created_at, u.last_login_at]),
  },
  requests: {
    title: 'طلبات الخدمة',
    columns: [
      { header: 'رقم الطلب', width: 14 }, { header: 'الخدمة', width: 18 }, { header: 'الشركة', width: 26 }, { header: 'العميل', width: 20 }, { header: 'المدينة', width: 12 },
      { header: 'الحالة', width: 12 }, { header: 'عاجل', width: 7 }, { header: 'عرض السعر', width: 11, type: 'money' }, { header: 'التاريخ', width: 13, type: 'date' }, { header: 'اكتمل', width: 13, type: 'date' },
    ],
    rows: async () =>
      (await sql`
        SELECT r.*, s.name_ar AS service_ar, c.name AS company, u.name AS customer, ci.name_ar AS city_ar
        FROM service_requests r JOIN services s ON s.id = r.service_id JOIN companies c ON c.id = r.company_id JOIN users u ON u.id = r.customer_id
        LEFT JOIN cities ci ON ci.id = r.city_id ORDER BY r.created_at DESC LIMIT ${LIMIT}`).map((r) => [
        r.ref, r.service_ar, r.company, r.customer, r.city_ar, st(r.status), r.urgent ? 'نعم' : '', r.quote_amount == null ? null : Number(r.quote_amount), r.created_at, r.completed_at,
      ]),
  },
  reviews: {
    title: 'التقييمات',
    columns: [{ header: 'الشركة', width: 26 }, { header: 'العميل', width: 20 }, { header: 'التقييم', width: 9, type: 'number' }, { header: 'التعليق', width: 50 }, { header: 'الحالة', width: 10 }, { header: 'الإشراف التلقائي', width: 16 }, { header: 'التاريخ', width: 13, type: 'date' }],
    rows: async () =>
      (await sql`
        SELECT rv.*, c.name AS company, u.name AS customer FROM reviews rv JOIN companies c ON c.id = rv.company_id JOIN users u ON u.id = rv.customer_id
        ORDER BY rv.created_at DESC LIMIT ${LIMIT}`).map((r) => [
        r.company, r.customer, Number(r.rating), r.comment, st(r.status), r.auto_flag === 'abuse' ? 'كلام مسيء' : r.auto_flag === 'suspected_fake' ? 'تقييم مشبوه' : '', r.created_at,
      ]),
  },
  payments: {
    title: 'مدفوعات الاشتراكات',
    columns: [{ header: 'رقم العملية', width: 16 }, { header: 'الشركة', width: 26 }, { header: 'الباقة', width: 16 }, { header: 'المبلغ', width: 11, type: 'money' }, { header: 'الخصم', width: 10, type: 'money' }, { header: 'الطريقة', width: 13 }, { header: 'الحالة', width: 10 }, { header: 'تاريخ الدفع', width: 13, type: 'date' }],
    rows: async () =>
      (await sql`
        SELECT p.*, c.name AS company, pl.name_ar AS plan_ar FROM payments p JOIN companies c ON c.id = p.company_id JOIN plans pl ON pl.id = p.plan_id
        ORDER BY p.created_at DESC LIMIT ${LIMIT}`).map((p) => [
        p.ref, p.company, p.plan_ar, sar(p.amount_halalas), sar(p.discount_halalas) || null,
        { moyasar: 'بطاقة (ميسّر)', bank_transfer: 'تحويل بنكي', manual: p.note === 'trial' ? 'تجربة مجانية' : p.note === 'referral' ? 'مكافأة دعوة' : 'يدوي' }[p.provider] || p.provider,
        st(p.status), p.paid_at,
      ]),
  },
  'market-orders': {
    title: 'طلبات فزعة ماركت',
    columns: [{ header: 'رقم الطلب', width: 14 }, { header: 'الإعلان', width: 30 }, { header: 'البائع', width: 24 }, { header: 'المشتري', width: 20 }, { header: 'الكمية', width: 9, type: 'number' }, { header: 'الإجمالي', width: 12, type: 'money' }, { header: 'العمولة', width: 10, type: 'money' }, { header: 'الحالة', width: 14 }, { header: 'التاريخ', width: 13, type: 'date' }],
    rows: async () =>
      (await sql`
        SELECT o.*, l.title, c.name AS seller, u.name AS buyer FROM market_orders o JOIN market_listings l ON l.id = o.listing_id
        JOIN companies c ON c.id = o.company_id JOIN users u ON u.id = o.buyer_id ORDER BY o.created_at DESC LIMIT ${LIMIT}`).map((o) => [
        o.ref, o.title, o.seller, o.buyer, Number(o.quantity), sar(o.total_halalas), sar(o.commission_halalas), st(o.status), o.created_at,
      ]),
  },
};
export const EXPORT_KINDS = Object.keys(EXPORTS);

/** ملف Excel بهوية فزعة لجدول من جداول الإدارة */
export async function exportWorkbook(kind) {
  const e = EXPORTS[kind];
  const rows = await e.rows();
  const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  const buffer = buildWorkbook({
    title: `فزعة — ${e.title}`,
    sheets: [
      {
        name: e.title,
        title: `فزعة — ${e.title}`,
        subtitle: `تصدير يوم ${today} — ${rows.length} صف${rows.length >= LIMIT ? ' (أول 10,000)' : ''}. تقدر ترتب وتفلتر من الأسهم في صف العناوين.`,
        columns: e.columns,
        rows,
        zebra: true,
        filter: true,
      },
    ],
  });
  return { buffer, filename: `فزعة-${e.title.replace(/\s+/g, '-')}-${today}.xlsx`, count: rows.length };
}
