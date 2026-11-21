import crypto from 'node:crypto';
import { sql, one } from '../db/index.js';
import { config } from '../config.js';

/*
  تقويم الشركة: المواعيد (الطلبات المقبولة والشغّالة) بالأسبوع، ورابط تقويم سري يضيفه صاحب الشركة أو الفني
  في تقويم الجوال — يتحدث لحاله. بدون جوال العميل أو عنوانه في التقويم (الحي بس).
*/
export const SLOT_HOURS = { morning: [9, 12], afternoon: [13, 17], evening: [17, 21], any: [9, 18] };

/** مواعيد الشركة (أو الفني) بين تاريخين */
export async function appointments({ companyId = null, techId = null, from, to }) {
  // بدون شركة ولا فني ما نرجع شي: الفلتر الفاضي كان يرجّع مواعيد كل الشركات (حساب شركة جديد بدون ملف شركة كان يشوفها من رابط التقويم)
  if (!companyId && !techId) return [];
  const rows = await sql`
    SELECT sr.ref, sr.status, sr.appointment_date::text AS date, sr.appointment_time AS time, sr.district, sr.area_id, sr.city_id,
           s.name_ar, s.name_en, s.icon, u.name AS customer_name, t.name AS tech_name, sr.assigned_to
    FROM service_requests sr JOIN services s ON s.id = sr.service_id JOIN users u ON u.id = sr.customer_id
    LEFT JOIN users t ON t.id = sr.assigned_to
    WHERE sr.status IN ('accepted', 'in_progress', 'completed') AND sr.appointment_date BETWEEN ${from}::date AND ${to}::date
      ${companyId ? sql`AND sr.company_id = ${companyId}` : sql``}
      ${techId ? sql`AND sr.assigned_to = ${techId}` : sql``}
    ORDER BY sr.appointment_date, array_position(ARRAY['morning','afternoon','evening','any']::text[], sr.appointment_time)
    LIMIT 500`;
  return rows.map((r) => ({
    ref: r.ref,
    status: r.status,
    date: r.date,
    time: r.time || 'any',
    district: r.district,
    areaId: r.area_id,
    cityId: r.city_id,
    service: { nameAr: r.name_ar, nameEn: r.name_en, icon: r.icon },
    customer: (r.customer_name || '').split(' ')[0],
    tech: r.tech_name ? { id: r.assigned_to, name: r.tech_name } : null,
  }));
}

export async function feedUrl(userId, { reset = false } = {}) {
  let u = await one(sql`SELECT calendar_token FROM users WHERE id = ${userId}`);
  if (!u?.calendar_token || reset) {
    [u] = await sql`UPDATE users SET calendar_token = ${crypto.randomBytes(20).toString('hex')} WHERE id = ${userId} RETURNING calendar_token`;
  }
  return `${config.apiPublicUrl}/api/calendar/${u.calendar_token}.ics`;
}

const esc = (s) => String(s || '').replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r\n|\r|\n/g, '\\n');
const pad = (n) => String(n).padStart(2, '0');

/** ملف التقويم (iCalendar) لصاحب الرابط: صاحب شركة ← كل مواعيد شركته، فني ← مواعيده هو */
export async function feedIcs(token) {
  if (!/^[a-f0-9]{40}$/.test(token)) return null;
  const u = await one(sql`
    SELECT u.id, u.role, c.id AS company_id, m.company_id AS member_company FROM users u
    LEFT JOIN companies c ON c.owner_id = u.id LEFT JOIN company_members m ON m.user_id = u.id
    WHERE u.calendar_token = ${token} AND u.status = 'active'`);
  if (!u || !['company', 'staff'].includes(u.role)) return null;
  if (u.role === 'company' && !u.company_id) return null; // مالك بدون ملف شركة (لسه ما سجّل أو انحذفت شركته)
  const today = new Date(Date.now() + 3 * 3600_000);
  const from = new Date(today.getTime() - 14 * 86_400_000).toISOString().slice(0, 10);
  const to = new Date(today.getTime() + 90 * 86_400_000).toISOString().slice(0, 10);
  const list = await appointments(u.role === 'company' ? { companyId: u.company_id, from, to } : { techId: u.id, from, to });
  const stamp = `${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`;
  const base = u.role === 'company' ? '/company/requests/' : '/team/jobs/';
  const events = list.flatMap((a) => {
    const [h1, h2] = SLOT_HOURS[a.time] || SLOT_HOURS.any;
    const day = a.date.replaceAll('-', '');
    const link = `${config.appUrl}${base}${a.ref}`;
    return [
      'BEGIN:VEVENT',
      `UID:${a.ref}@fazaa`,
      `DTSTAMP:${stamp}`,
      `DTSTART;TZID=Asia/Riyadh:${day}T${pad(h1)}0000`,
      `DTEND;TZID=Asia/Riyadh:${day}T${pad(h2)}0000`,
      `SUMMARY:${esc(`${a.service.nameAr} — ${a.customer}${a.district ? ` (${a.district})` : ''}`)}`,
      `DESCRIPTION:${esc(`طلب ${a.ref}${a.tech ? `\nالفني: ${a.tech.name}` : ''}\n${link}`)}`,
      `URL:${link}`,
      a.status === 'completed' ? 'STATUS:CONFIRMED' : 'STATUS:TENTATIVE',
      'END:VEVENT',
    ];
  });
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Fazaa//Company Calendar//AR',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:مواعيد فزعة',
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'BEGIN:VTIMEZONE',
    'TZID:Asia/Riyadh',
    'BEGIN:STANDARD',
    'DTSTART:19700101T000000',
    'TZOFFSETFROM:+0300',
    'TZOFFSETTO:+0300',
    'END:STANDARD',
    'END:VTIMEZONE',
    ...events,
    'END:VCALENDAR',
  ].join('\r\n');
}
