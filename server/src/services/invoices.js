import QRCode from 'qrcode';
import { sql, one } from '../db/index.js';

/*
  الفاتورة الضريبية المبسطة (هيئة الزكاة والضريبة والجمارك — المرحلة الأولى):
  تطلع تلقائيًا للطلب اللي خلص لو الشركة مسجلة في الضريبة (عندها رقم ضريبي) وعرض السعر فيه ضريبة 15%.
  رقم تسلسلي لكل شركة، وبيانات الفاتورة تنحفظ وقت إصدارها (ما تتغير بعدين)، ورمز QR بصيغة TLV المعتمدة.
*/
const round2 = (n) => Math.round(n * 100) / 100;

export const invoiceEligible = (row) =>
  row.status === 'completed' && !!row.company_vat && ['included', 'added'].includes(row.quote_items?.vat) && Number(row.quote_amount) > 0;

/** رمز QR حسب مواصفات الهيئة: اسم البائع، الرقم الضريبي، وقت الفاتورة، الإجمالي مع الضريبة، مبلغ الضريبة (TLV ← Base64) */
export function zatcaTlv({ seller, vatNumber, issuedAt, total, vat }) {
  const values = [seller, vatNumber, new Date(issuedAt).toISOString().replace(/\.\d{3}Z$/, 'Z'), Number(total).toFixed(2), Number(vat).toFixed(2)];
  return Buffer.concat(
    values.map((v, i) => {
      const bytes = Buffer.from(String(v), 'utf8').subarray(0, 255);
      return Buffer.concat([Buffer.from([i + 1, bytes.length]), bytes]);
    })
  ).toString('base64');
}

/** تصدر الفاتورة مرة وحدة (أول ما تنطلب) — نفس الطلب يرجع نفس الفاتورة دايمًا */
export async function issueInvoice(row) {
  const existing = await one(sql`SELECT * FROM invoices WHERE request_id = ${row.id}`);
  if (existing) return existing;
  const q = row.quote_items || {};
  const total = round2(Number(row.quote_amount));
  // الضريبة 15%: في الحالتين (مضافة أو شاملة) = الإجمالي − الإجمالي ÷ 1.15
  const vat = round2(Number(q.vatAmount ?? total - total / 1.15));
  const items = (q.items?.length ? q.items : [{ label: row.service_ar, qty: 1, price: total, total }]).map((it) => ({ label: String(it.label).slice(0, 200), qty: Number(it.qty), price: Number(it.price), total: Number(it.total) }));
  // طلب منشأة: الفاتورة باسمها ورقمها الضريبي
  const org = row.org_id ? await one(sql`SELECT name, vat_number FROM organizations WHERE id = ${row.org_id}`) : null;
  return sql.begin(async (tx) => {
    // رقم تسلسلي بدون فراغات ولا تكرار حتى لو انطلبت فاتورتين بنفس اللحظة
    await tx`SELECT pg_advisory_xact_lock(73215300, ${row.company_id})`;
    const again = await one(tx`SELECT * FROM invoices WHERE request_id = ${row.id}`);
    if (again) return again;
    const [{ next }] = await tx`SELECT COALESCE(MAX(number), 0) + 1 AS next FROM invoices WHERE company_id = ${row.company_id}`;
    const [inv] = await tx`
      INSERT INTO invoices (request_id, company_id, number, seller_name, vat_number, seller_cr, buyer_name, buyer_vat, vat_mode, items, subtotal, vat_amount, total)
      VALUES (${row.id}, ${row.company_id}, ${next}, ${row.company_name}, ${row.company_vat}, ${row.company_cr ?? null}, ${org?.name ?? row.customer_name ?? null}, ${org?.vat_number ?? null},
              ${q.vat}, ${tx.json(items)}, ${round2(total - vat)}, ${vat}, ${total})
      RETURNING *`;
    return inv;
  });
}

export async function invoiceView(inv, row) {
  const tlv = zatcaTlv({ seller: inv.seller_name, vatNumber: inv.vat_number, issuedAt: inv.issued_at, total: inv.total, vat: inv.vat_amount });
  return {
    number: String(inv.number).padStart(6, '0'),
    issuedAt: inv.issued_at,
    ref: row.ref,
    seller: { name: inv.seller_name, vatNumber: inv.vat_number, crNumber: inv.seller_cr, logo: row.company_logo_url ?? null, phone: row.company_phone ?? null },
    buyer: inv.buyer_name,
    buyerVat: inv.buyer_vat,
    vatMode: inv.vat_mode,
    items: inv.items,
    subtotal: Number(inv.subtotal),
    vatAmount: Number(inv.vat_amount),
    total: Number(inv.total),
    qr: await QRCode.toDataURL(tlv, { margin: 1, width: 220, errorCorrectionLevel: 'M' }),
  };
}
