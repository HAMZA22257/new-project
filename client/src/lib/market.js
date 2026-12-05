import { useQuery } from '@tanstack/react-query';
import { get } from './api.js';
import { formatNumber, intl } from './format.js';

// أدوات فزعة ماركت في الواجهة (التسميات فقط — كل الحسابات والصلاحيات في الخادم)

export function useMarketMeta() {
  const q = useQuery({ queryKey: ['market-meta'], queryFn: () => get('/market/meta'), staleTime: 5 * 60_000 });
  const data = q.data || { categories: [], units: [], conditions: [] };
  const flat = data.categories.flatMap((c) => [{ ...c, parent: null }, ...c.children.map((ch) => ({ ...ch, parent: c }))]);
  return {
    ...q,
    meta: q.data,
    categories: data.categories,
    flatCategories: flat,
    categoryById: (id) => flat.find((c) => c.id === Number(id)),
    categoryBySlug: (slug) => flat.find((c) => c.slug === slug),
  };
}

export const UNIT_LABELS = {
  kg: ['كجم', 'kg'],
  ton: ['طن', 'ton'],
  piece: ['قطعة', 'piece'],
  meter: ['متر', 'm'],
  m2: ['م²', 'm²'],
  m3: ['م³', 'm³'],
  liter: ['لتر', 'L'],
  roll: ['لفة', 'roll'],
  pallet: ['طبلية', 'pallet'],
  box: ['صندوق', 'box'],
  set: ['طقم', 'set'],
  lot: ['دفعة كاملة', 'lot'],
};

export function unitLabel(unit, tr) {
  const pair = UNIT_LABELS[unit] || [unit, unit];
  return tr(pair[0], pair[1]);
}

export const CONDITION_LABELS = {
  new: ['جديد', 'New'],
  like_new: ['شبه جديد', 'Like new'],
  used: ['مستعمل', 'Used'],
  refurbished: ['مُجدَّد', 'Refurbished'],
  scrap: ['خردة / سكراب', 'Scrap'],
};

export function conditionLabel(c, tr) {
  const pair = CONDITION_LABELS[c] || [c, c];
  return tr(pair[0], pair[1]);
}

export function formatQty(q, unit, locale, tr) {
  return `${intl('NumberFormat', locale === 'ar' ? 'ar-SA-u-nu-latn' : 'en-SA', { maximumFractionDigits: 3 }).format(q)} ${unitLabel(unit, tr)}`;
}

export function money(n, locale) {
  if (n == null) return '—';
  const num = intl('NumberFormat', locale === 'ar' ? 'ar-SA-u-nu-latn' : 'en-SA', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(n);
  return locale === 'ar' ? `${num} ر.س` : `SAR ${num}`;
}

export const ORDER_STATUS = {
  inquiry: ['طلب جديد', 'Inquiry', 'brand'],
  order_created: ['ينتظر الدفع', 'Awaiting payment', 'amber'],
  payment_pending: ['الدفع قاعد يكمل', 'Payment pending', 'amber'],
  paid: ['مدفوع', 'Paid', 'green'],
  processing: ['قيد التجهيز', 'Processing', 'brand'],
  ready: ['جاهز للتسليم', 'Ready', 'brand'],
  delivered: ['انسلّم — ينتظر التأكيد', 'Delivered — awaiting confirmation', 'purple'],
  completed: ['مكتمل', 'Completed', 'green'],
  paid_out: ['مكتمل وتمت التسوية', 'Completed & settled', 'green'],
  cancelled: ['ملغي', 'Cancelled', 'slate'],
  refunded: ['مسترد', 'Refunded', 'slate'],
  disputed: ['نزاع مفتوح', 'In dispute', 'red'],
};

export function orderStatusLabel(s, tr) {
  const [ar, en] = ORDER_STATUS[s] || [s, s];
  return tr(ar, en);
}

export const LISTING_STATUS = {
  draft: ['مسودة', 'Draft', 'slate'],
  pending_review: ['قيد المراجعة', 'In review', 'amber'],
  published: ['منشور', 'Published', 'green'],
  rejected: ['يحتاج تعديل', 'Needs changes', 'red'],
  paused: ['موقوف مؤقتًا', 'Paused', 'slate'],
  sold_out: ['نفدت الكمية', 'Sold out', 'purple'],
  removed: ['أُزيل', 'Removed', 'red'],
};

export const DISPUTE_REASONS = {
  not_received: ['الطلب ما وصل', 'Not received'],
  not_as_described: ['مو مطابق للوصف', 'Not as described'],
  damaged: ['تالف', 'Damaged'],
  quantity_mismatch: ['الكمية مو مطابقة', 'Quantity mismatch'],
  quality_issue: ['مشكلة في الجودة', 'Quality issue'],
  seller_unresponsive: ['البائع ما يرد', 'Seller unresponsive'],
  buyer_unresponsive: ['المشتري ما يرد', 'Buyer unresponsive'],
  payment_issue: ['مشكلة في الدفع', 'Payment issue'],
  other: ['سبب آخر', 'Other'],
};

export const DISPUTE_STATUS = {
  open: ['مفتوح', 'Open', 'red'],
  under_review: ['قيد المراجعة', 'Under review', 'amber'],
  awaiting_evidence: ['ينتظر أدلة زيادة', 'Awaiting evidence', 'amber'],
  resolved: ['صدر القرار', 'Resolved', 'green'],
  closed: ['مغلق', 'Closed', 'slate'],
};

export const RESOLUTIONS = {
  refund_full: ['استرداد كامل للمشتري', 'Full refund to buyer'],
  refund_partial: ['استرداد جزئي للمشتري', 'Partial refund to buyer'],
  release_to_seller: ['تحويل المبلغ للبائع', 'Release to seller'],
  resume: ['استكمال الطلب', 'Resume the order'],
  withdrawn: ['سُحب النزاع', 'Withdrawn'],
};

export const REPORT_REASONS = {
  prohibited_item: ['مادة ممنوعة', 'Prohibited item'],
  fraud: ['احتيال', 'Fraud'],
  misleading: ['معلومات مضللة', 'Misleading'],
  counterfeit: ['بضاعة مقلدة', 'Counterfeit'],
  contact_bypass: ['محاولة تواصل برا المنصة', 'Contact outside the platform'],
  abuse: ['إساءة', 'Abuse'],
  spam: ['رسائل مزعجة', 'Spam'],
  other: ['سبب آخر', 'Other'],
};

/** نص رسائل النظام في المحادثة (تُخزن كرموز في الخادم) */
export function systemMessageText(code, ref, tr) {
  const map = {
    inquiry: [`المشتري أرسل طلب شراء ${ref}`, `Buyer sent order request ${ref}`],
    confirmed: [`البائع أكّد الطلب ${ref} — ينتظر الدفع`, `Seller confirmed ${ref} — awaiting payment`],
    offer_accepted: [`البائع قبل عرض السعر للطلب ${ref} 🎉 — ينتظر الدفع`, `The seller accepted the offer on ${ref} — awaiting payment`],
    offer_countered: [`البائع رد على العرض بسعر ثاني للطلب ${ref}`, `The seller countered the offer on ${ref}`],
    declined: [`البائع اعتذر عن الطلب ${ref}`, `Seller declined ${ref}`],
    cancelled: [`انلغى الطلب ${ref}`, `Order ${ref} was cancelled`],
    expired: [`انتهت مهلة الطلب ${ref}`, `Order ${ref} expired`],
    paid: [`تم الدفع للطلب ${ref} عن طريق فزعة`, `Order ${ref} was paid through Fazaa`],
    processing: [`بدأ تجهيز الطلب ${ref}`, `Order ${ref} is being prepared`],
    ready: [`الطلب ${ref} جاهز للتسليم`, `Order ${ref} is ready`],
    delivered: [`البائع سلّم الطلب ${ref}`, `Seller delivered ${ref}`],
    completed: [`اكتمل الطلب ${ref}`, `Order ${ref} completed`],
    refunded: [`رجع مبلغ الطلب ${ref}`, `Order ${ref} was refunded`],
    ai_scam_warning: ['⚠️ مساعد فزعة لاحظ في المحادثة شي ممكن يكون محاولة نصب. لا تحوّل أي مبلغ ولا ترسل أي كود أو بيانات برا فزعة، وادفع من زر الدفع داخل الطلب بس. لو تشك بشي بلّغنا من زر «إبلاغ».', '⚠️ Fazaa assistant noticed something in this chat that may be a scam. Don’t transfer money or share any code or details outside Fazaa — pay only with the pay button in the order. If in doubt, use Report.'],
    scam_warning: ['⚠️ تنبيه من فزعة: ادفع من زر الدفع داخل فزعة بس، ولا تحوّل عربون أو مبلغ لحساب شخصي أو بطاقات شحن، ولا تعطي أحد كود التحقق. أي دفع برا فزعة على مسؤوليتك وما يشمله الضمان.', '⚠️ Fazaa warning: pay only with the pay button inside Fazaa, never send a deposit to a personal account or gift cards, and never share a verification code. Anything paid outside Fazaa is at your own risk and not covered.'],
    disputed: [`فُتح نزاع على الطلب ${ref}`, `A dispute was opened on ${ref}`],
    dispute_resolved: [`صدر قرار الإدارة في نزاع الطلب ${ref}`, `The admin decided the dispute on ${ref}`],
  };
  const pair = map[code] || [code, code];
  return tr(pair[0], pair[1]);
}

/** نص حدث في سجل الطلب (تغيير حالة أو حدث مالي/نزاع) */
const TIMELINE_ACTIONS = {
  bank_transfer_recorded: ['سجّلت الإدارة تحويلًا بنكيًا مستلمًا', 'Admin recorded a received bank transfer'],
  payment_not_applied: ['وصلت دفعة بعد ما تسكّر الطلب وبترجع تلقائيًا', 'A late payment arrived and is refunded automatically'],
  refund_succeeded: ['تم الاسترداد للمشتري', 'Refund sent to the buyer'],
  refund_failed: ['ما قدرنا نرجّع المبلغ عن طريق البوابة — الإدارة تتابعه', 'Refund failed at the gateway — admin is following up'],
  payout_paid: ['تم تحويل مستحق البائع', 'Seller payout sent'],
  payout_hold: ['عُلّق مستحق البائع', 'Seller payout put on hold'],
  payout_release: ['أُلغي تعليق مستحق البائع', 'Seller payout released'],
  opened: ['فُتح نزاع', 'Dispute opened'],
  evidence_added: ['أُضيف دليل للنزاع', 'Evidence added to the dispute'],
  note_added: ['أُضيفت ملاحظة للنزاع', 'Note added to the dispute'],
  start_review: ['بدأت الإدارة مراجعة النزاع', 'Admin started reviewing the dispute'],
  request_evidence: ['الإدارة طلبت أدلة زيادة', 'Admin requested more evidence'],
  note: ['ملاحظة من الإدارة', 'Admin note'],
  withdrawn: ['سُحب النزاع', 'Dispute withdrawn'],
};

export function timelineText(t, tr) {
  if (t.action?.startsWith('resolved_')) return tr('صدر قرار الإدارة في النزاع', 'Admin decided the dispute');
  if (TIMELINE_ACTIONS[t.action]) return tr(...TIMELINE_ACTIONS[t.action]);
  if (t.to) return orderStatusLabel(t.to, tr);
  return t.action;
}

/** ملاحظة الحدث للعرض (تُخفى الرموز الداخلية مثل اسم مزود الدفع) */
export function timelineNote(t, tr) {
  const n = t.note;
  if (!n || ['moyasar', 'bank_transfer', 'payment_window_expired', 'inquiry_expired'].includes(n)) return null;
  if (DISPUTE_REASONS[n]) return tr(...DISPUTE_REASONS[n]);
  return n;
}

export { formatNumber };
