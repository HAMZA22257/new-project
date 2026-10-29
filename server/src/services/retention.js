import { sql } from '../db/index.js';
import { storage, thumbKey } from '../integrations/storage.js';
import { getSetting, setSetting } from './settings.js';
import { log } from '../lib/logger.js';

/*
  تنظيف الصور القديمة في المحادثات (توفير مساحة الجهاز/التخزين):
  صور الرسايل في الطلبات اللي خلصت (أو انلغت) ومحادثات الماركت الخاملة، بعد مدة يحددها صاحب الموقع.
  الرسالة نفسها تبقى (النص)، والصورة بس تنشال. 0 = لا تحذف أبدًا.
*/

const KEY = 'media_retention';
export const RETENTION_CHOICES = [0, 6, 12, 24];
const DEFAULTS = { chatPhotoMonths: 12 };
// رسالة كانت صورة بس: يبقى مكانها نص بسيط (قاعدة البيانات ما تقبل رسالة فاضية)
export const REMOVED = '(انحذفت الصورة)';

export async function retentionSettings() {
  return { ...DEFAULTS, ...((await getSetting(KEY)) || {}) };
}

export async function saveRetention({ chatPhotoMonths }, userId) {
  const value = { chatPhotoMonths: RETENTION_CHOICES.includes(Number(chatPhotoMonths)) ? Number(chatPhotoMonths) : DEFAULTS.chatPhotoMonths };
  await setSetting(KEY, value, userId);
  return value;
}

async function dropFiles(keys) {
  for (const key of keys) {
    for (const k of new Set([key, thumbKey(key)])) await storage.delete(k).catch(() => {});
  }
}

/** يشتغل مع مهمة التنظيف (كل ساعة) — دفعات صغيرة عشان ما يثقل */
export async function pruneOldChatPhotos({ limit = 200 } = {}) {
  const { chatPhotoMonths } = await retentionSettings();
  if (!chatPhotoMonths) return 0;
  const requestRows = await sql`
    SELECT m.id, m.image_key FROM request_messages m JOIN service_requests sr ON sr.id = m.request_id
    WHERE m.image_key IS NOT NULL AND sr.status IN ('completed', 'cancelled', 'rejected')
      AND COALESCE(sr.completed_at, sr.updated_at) < now() - make_interval(months => ${chatPhotoMonths})
    ORDER BY m.id LIMIT ${limit}`;
  const marketRows = await sql`
    SELECT m.id, m.image_key FROM market_messages m JOIN market_threads t ON t.id = m.thread_id
    WHERE m.image_key IS NOT NULL AND COALESCE(t.last_message_at, t.created_at) < now() - make_interval(months => ${chatPhotoMonths})
    ORDER BY m.id LIMIT ${limit}`;
  if (requestRows.length) {
    await sql`UPDATE request_messages SET image_key = NULL, body = CASE WHEN body = '' AND lat IS NULL THEN ${REMOVED} ELSE body END WHERE id IN ${sql(requestRows.map((r) => r.id))}`;
    await dropFiles(requestRows.map((r) => r.image_key));
  }
  if (marketRows.length) {
    await sql`UPDATE market_messages SET image_key = NULL, body = CASE WHEN body = '' THEN ${REMOVED} ELSE body END WHERE id IN ${sql(marketRows.map((r) => r.id))}`;
    await dropFiles(marketRows.map((r) => r.image_key));
  }
  // البصمات القديمة (نفس مدة صور المحادثات)
  const voiceRows = await sql`
    SELECT m.id, m.voice_key FROM request_messages m JOIN service_requests sr ON sr.id = m.request_id
    WHERE m.voice_key IS NOT NULL AND sr.status IN ('completed', 'cancelled', 'rejected')
      AND COALESCE(sr.completed_at, sr.updated_at) < now() - make_interval(months => ${chatPhotoMonths})
    ORDER BY m.id LIMIT ${limit}`;
  if (voiceRows.length) {
    await sql`UPDATE request_messages SET voice_key = NULL, voice_mime = NULL, voice_seconds = NULL, body = CASE WHEN body = '' AND lat IS NULL AND image_key IS NULL THEN ${REMOVED} ELSE body END WHERE id IN ${sql(voiceRows.map((r) => r.id))}`;
    await dropFiles(voiceRows.map((r) => r.voice_key));
  }
  // الفيديوهات القديمة (نفس المدة)
  const videoRows = await sql`
    SELECT m.id, m.video_key FROM request_messages m JOIN service_requests sr ON sr.id = m.request_id
    WHERE m.video_key IS NOT NULL AND sr.status IN ('completed', 'cancelled', 'rejected')
      AND COALESCE(sr.completed_at, sr.updated_at) < now() - make_interval(months => ${chatPhotoMonths})
    ORDER BY m.id LIMIT ${limit}`;
  if (videoRows.length) {
    await sql`UPDATE request_messages SET video_key = NULL, video_mime = NULL, body = CASE WHEN body = '' AND lat IS NULL AND image_key IS NULL AND voice_key IS NULL THEN ${REMOVED} ELSE body END WHERE id IN ${sql(videoRows.map((r) => r.id))}`;
    await dropFiles(videoRows.map((r) => r.video_key));
  }
  const n = requestRows.length + marketRows.length + voiceRows.length + videoRows.length;
  if (n) log.info('old chat photos removed', { count: n, months: chatPhotoMonths });
  return n;
}
