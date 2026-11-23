import { sql, one } from '../db/index.js';
import { HttpError, notFound } from '../lib/errors.js';
import { aiStatus, askClaudeJson } from '../integrations/claude.js';
import { detectContactInfo } from '../lib/contactGuard.js';
import { priceGuide } from './discovery.js';
import { aiAllowed } from './assistant.js';
import { isPro } from './companies.js';

/*
  مساعد الكتابة للشركات (بالذكاء الاصطناعي): يكتب وصف الشركة، ورد على العميل في المحادثة، ويقترح بنود عرض السعر.
  الشركة تراجع النص وتعدّله قبل ما ترسله — ما ينرسل شي لحاله. بدون أرقام تواصل أو روابط أبدًا.
*/
const dailyLimitFor = (company) => (isPro(company) ? 40 : 10);
const SYSTEM = `You help service companies on Fazaa, a Saudi services marketplace, write short texts in natural Saudi Arabic: friendly, polite, professional and clear.
Rules: never include phone numbers, emails, links, social media handles or any contact details. Do not invent facts, warranties, discounts or prices that are not in the given data.
Never offer free consultations, free visits, discounts or special offers, and never ask the customer to call or contact you outside Fazaa — unless the given data says so.
Keep texts concise and ready to send. Write prices in Saudi riyals as plain numbers.`;
const TEXT = { type: 'object', properties: { text: { type: 'string' } }, required: ['text'], additionalProperties: false };
const QUOTE = {
  type: 'object',
  properties: {
    items: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, qty: { type: 'number' }, price: { type: 'number' } }, required: ['label', 'qty', 'price'], additionalProperties: false } },
    note: { type: 'string' },
  },
  required: ['items', 'note'],
  additionalProperties: false,
};
// بعض الموديلات (خصوصًا المجانية) تضيف من عندها "استشارة مجانية" أو "اتصل بنا" أو ضمان — نشيل الجملة كاملة،
// إلا لو المعلومة موجودة في بيانات الشركة أو ملاحظات صاحبها
const PROMISES = [/مجان|free/i, /خصم|تخفيض|discount/i, /اتصل|تواصل معنا|كلمنا|راسلنا|call us|contact us/i, /ضمان|warrant/i];
export function dropPromises(text, facts = '') {
  const parts = String(text || '').split(/(?<=[.!؟?\n])\s*/);
  return parts.filter((p) => !PROMISES.some((re) => re.test(p) && !re.test(facts))).join(' ').trim();
}
const clean = (s, n) => {
  const t = String(s || '').trim().slice(0, n);
  return t && !detectContactInfo(t).found ? t : null;
};

async function loadRequest(company, ref) {
  const r = await one(sql`
    SELECT sr.*, s.name_ar AS service_ar, st.name_ar AS type_ar, ci.name_ar AS city_ar FROM service_requests sr
    JOIN services s ON s.id = sr.service_id LEFT JOIN service_types st ON st.id = sr.service_type_id LEFT JOIN cities ci ON ci.id = sr.city_id
    WHERE sr.ref = ${ref} AND sr.company_id = ${company.id}`);
  if (!r) throw notFound();
  return r;
}

export async function companyAiWrite(company, { kind, ref, hint }) {
  if (!aiStatus().configured) throw new HttpError(503, 'ai_not_configured');
  const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM audit_logs WHERE action = 'company.ai_write' AND target_type = 'company' AND target_id = ${company.id} AND created_at > now() - interval '1 day'`;
  if (n >= dailyLimitFor(company) || !(await aiAllowed())) throw new HttpError(429, 'ai_daily_limit');
  const note = hint ? `\nThe company owner's notes (follow them): ${hint}` : '';

  if (kind === 'description') {
    const services = await sql`SELECT s.name_ar FROM company_services cs JOIN services s ON s.id = cs.service_id WHERE cs.company_id = ${company.id} ORDER BY cs.id LIMIT 15`;
    const city = await one(sql`SELECT name_ar FROM cities WHERE id = ${company.city_id}`);
    const facts = [
      `Name: ${company.name}`,
      `Type: ${company.kind === 'individual' ? 'independent technician' : 'company'}`,
      city && `City: ${city.name_ar}`,
      services.length && `Services: ${services.map((s) => s.name_ar).join('، ')}`,
      company.founded_year && `Working since: ${company.founded_year}`,
      company.warranty_days > 0 && `Warranty on work: ${company.warranty_days} days`,
      company.description && `Current description: ${company.description}`,
    ].filter(Boolean);
    const out = await askClaudeJson({ system: SYSTEM, content: `Write the "about us" text for this profile (3–6 short sentences, 300–800 characters).\n${facts.join('\n')}${note}`, schema: TEXT, maxTokens: 1500 });
    const text = clean(dropPromises(out?.text, facts.join('\n') + note), 3000);
    if (!text) throw new HttpError(502, 'ai_failed');
    return { text };
  }

  if (!ref) throw new HttpError(422, 'validation_failed', { fields: { ref: 'required' } });
  const r = await loadRequest(company, ref);
  const job = [
    `Service: ${r.service_ar}${r.type_ar ? ` — ${r.type_ar}` : ''}`,
    r.city_ar && `City: ${r.city_ar}`,
    `Customer request: ${r.details}`,
    Array.isArray(r.extra_services) && r.extra_services.length && `Also in the same visit: ${r.extra_services.map((x) => `${x.nameAr}${x.note ? ` (${x.note})` : ''}`).join('، ')}`,
    r.budget && `Customer budget: ${r.budget} SAR`,
    r.preferred_date && `Preferred date: ${new Date(r.preferred_date).toISOString().slice(0, 10)}`,
    company.warranty_days > 0 && `Company warranty on work: ${company.warranty_days} days`,
  ].filter(Boolean);

  if (kind === 'summary') {
    const messages = await sql`
      SELECT sender_side, body FROM request_messages WHERE request_id = ${r.id} AND body <> '' AND hidden_at IS NULL ORDER BY id DESC LIMIT 60`;
    if (messages.length < 4) throw new HttpError(422, 'validation_failed', { fields: { ref: 'too_short' } });
    const chat = messages.reverse().map((m) => `${m.sender_side === 'company' ? 'Company' : m.sender_side === 'fazaa' ? 'Fazaa' : 'Customer'}: ${m.body.slice(0, 400)}`).join('\n');
    const out = await askClaudeJson({
      system: SYSTEM,
      content: `Summarize this conversation for the company in Arabic as 3–6 short lines starting with "• ": what the customer needs, agreed price or open questions, agreed date/time, and what the company must do next. Only facts from the chat.\n${job.join('\n')}\n<chat>\n${chat}\n</chat>`,
      schema: TEXT,
      maxTokens: 900,
    });
    const text = clean(out?.text, 1500);
    if (!text) throw new HttpError(502, 'ai_failed');
    return { text };
  }

  if (kind === 'reply') {
    const messages = await sql`
      SELECT sender_side, body FROM request_messages WHERE request_id = ${r.id} AND body <> '' AND hidden_at IS NULL ORDER BY id DESC LIMIT 8`;
    const chat = messages.reverse().map((m) => `${m.sender_side === 'company' ? 'Company' : 'Customer'}: ${m.body}`).join('\n');
    const out = await askClaudeJson({
      system: SYSTEM,
      content: `Write the company's next chat reply to the customer (1–3 sentences).\n${job.join('\n')}\nConversation so far:\n${chat || '(no messages yet — write a short greeting and ask what is needed to give an accurate price)'}${note}`,
      schema: TEXT,
      maxTokens: 800,
    });
    const text = clean(dropPromises(out?.text, `${job.join('\n')}\n${chat}${note}`), 1000);
    if (!text) throw new HttpError(502, 'ai_failed');
    return { text };
  }

  // kind === 'quote': بنود من قائمة أسعار الشركة لهالخدمة، ومتوسط السوق كمرجع
  const prices = await sql`
    SELECT p.label, p.price_type, p.amount_min, p.amount_max, cs.title FROM prices p JOIN company_services cs ON cs.id = p.company_service_id
    WHERE cs.company_id = ${company.id} AND cs.service_id = ${r.service_id} ORDER BY p.sort_order, p.id LIMIT 20`;
  const guide = await priceGuide(r.service_id, r.city_id).catch(() => null);
  const list = prices.map((p) => `- ${[p.title, p.label].filter(Boolean).join(' — ')}: ${p.price_type === 'quote' ? 'on inspection' : `${p.amount_min}${p.amount_max ? `–${p.amount_max}` : ''} SAR`}`).join('\n');
  const out = await askClaudeJson({
    system: SYSTEM,
    content: `Suggest an itemized quote (1–6 items: label in Arabic, quantity, unit price in SAR without VAT) and a one-sentence note of what is included.
Base prices on the company's own price list first; if missing, stay within the market range.\n${job.join('\n')}
Company price list:\n${list || '(none)'}\n${guide ? `Market range for this service: ${guide.low}–${guide.high} SAR (median ${guide.median})` : ''}${note}`,
    schema: QUOTE,
    maxTokens: 1200,
  });
  const items = (out?.items || [])
    .map((it) => ({ label: clean(it.label, 120), qty: Math.min(10_000, Math.max(1, Number(it.qty) || 1)), price: Math.min(1_000_000, Math.max(0, Math.round(Number(it.price) || 0))) }))
    .filter((it) => it.label)
    .slice(0, 8);
  if (!items.length) throw new HttpError(502, 'ai_failed');
  return { items, note: clean(dropPromises(out?.note, `${job.join('\n')}\n${list}${note}`), 500) || '' };
}
