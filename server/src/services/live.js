import { sql } from '../db/index.js';
import { log } from '../lib/logger.js';

/*
  المحادثة لحظيًا: أي تغيير في الطلب (رسالة جديدة، "يكتب..."، تحديث حالة) ينبث لطرفي الطلب على طول.
  نستخدم LISTEN/NOTIFY في قاعدة البيانات — يشتغل حتى لو الموقع على أكثر من خادم.
*/
const CHANNEL = 'request_live';
const subs = new Map();
let listening = null;

function ensureListening() {
  if (!listening) {
    listening = sql
      .listen(CHANNEL, (payload) => {
        try {
          const { r, e } = JSON.parse(payload);
          for (const fn of subs.get(r) || []) fn(e);
        } catch {
          // رسالة تالفة: نتجاهلها
        }
      })
      .catch((err) => {
        log.error('live listen failed', { error: err.message });
        listening = null;
      });
  }
  return listening;
}

/** يشترك في أحداث طلب — يرجع دالة لإلغاء الاشتراك */
export async function subscribeRequest(requestId, fn) {
  await ensureListening();
  if (!subs.has(requestId)) subs.set(requestId, new Set());
  subs.get(requestId).add(fn);
  return () => {
    const set = subs.get(requestId);
    set?.delete(fn);
    if (set && !set.size) subs.delete(requestId);
  };
}

export function publishRequest(requestId, event) {
  return sql.notify(CHANNEL, JSON.stringify({ r: requestId, e: event })).catch(() => {});
}

// "يكتب...": مرة كل ثانيتين بالكثير لكل مستخدم
const lastTyping = new Map();
export function typingAllowed(userId) {
  const now = Date.now();
  if (now - (lastTyping.get(userId) || 0) < 2000) return false;
  lastTyping.set(userId, now);
  if (lastTyping.size > 5000) lastTyping.clear();
  return true;
}
