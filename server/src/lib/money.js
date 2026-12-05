// الحسابات المالية للسوق — كل المبالغ بالهللة (أعداد صحيحة) والحساب بـ BigInt لتجنب أخطاء الكسور العشرية.

/** ريال (حتى خانتين عشريتين) ← هللة */
export function toHalalas(sar) {
  return Math.round(Number(sar) * 100);
}

export function toSar(halalas) {
  return halalas == null ? null : Number(halalas) / 100;
}

/** الكمية بثلاث خانات عشرية كحد أقصى (مثل 2.5 طن) */
export function roundQty(q) {
  return Math.round(Number(q) * 1000) / 1000;
}

/** قيمة البند = الكمية × سعر الوحدة (مقربة لأقرب هللة) */
export function lineTotal(quantity, unitPriceHalalas) {
  const milli = BigInt(Math.round(Number(quantity) * 1000));
  const total = (milli * BigInt(unitPriceHalalas) + 500n) / 1000n;
  return Number(total);
}

/** النسبة المئوية (مثل 10 أو 7.5) ← نقاط أساس (1000 = 10%) */
export function percentToBp(percent) {
  return Math.round(Number(percent) * 100);
}

export function commissionFor(baseHalalas, bp) {
  return Number((BigInt(baseHalalas) * BigInt(bp) + 5000n) / 10000n);
}

/**
 * التسوية: العمولة تُحسب على قيمة البضاعة، ورسوم التوصيل معفاة لحد FREE_DELIVERY_HALALAS والزيادة تنحسب عليها العمولة
 * (وإلا البائع يحط السعر كله "رسوم توصيل" وسعر البضاعة هللة، فيهرب من العمولة)،
 * وأي مبلغ مسترد يُخصم من قيمة البضاعة أولًا. مبلغ البائع = المدفوع − المسترد − العمولة.
 * مثال: بضاعة 1000 ريال، عمولة 10% ← العمولة 100 ريال ومبلغ البائع 900 ريال.
 */
export const FREE_DELIVERY_HALALAS = 50_000; // 500 ريال
export function settlement({ subtotal, deliveryFee = 0, refunded = 0, bp }) {
  const total = subtotal + deliveryFee;
  const net = total - refunded;
  if (net < 0) throw new Error('refund exceeds total');
  const goodsNet = Math.max(0, subtotal + Math.max(0, deliveryFee - FREE_DELIVERY_HALALAS) - refunded);
  const commission = Math.min(net, commissionFor(goodsNet, bp));
  return { total, net, commission, sellerAmount: net - commission };
}

/** التحقق من رقم IBAN سعودي (SA + 22 رقمًا) مع خوارزمية mod-97 */
export function normalizeSaudiIban(input) {
  const iban = String(input || '').replace(/[\s-]/g, '').toUpperCase();
  if (!/^SA\d{22}$/.test(iban)) return null;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  const numeric = rearranged.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let remainder = 0;
  for (const ch of numeric) remainder = (remainder * 10 + Number(ch)) % 97;
  return remainder === 1 ? iban : null;
}
