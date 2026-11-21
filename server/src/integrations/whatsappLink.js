import QRCode from 'qrcode';
import { sql } from '../db/index.js';
import { config } from '../config.js';
import { encrypt, decrypt } from '../lib/crypto.js';
import { log } from '../lib/logger.js';
import { toWhatsappNumber } from '../lib/phone.js';

// ربط رقم واتساب المالك بالموقع كجهاز مرتبط (نفس فكرة واتساب ويب) عبر مكتبة Baileys.
// لا يحتاج حساب فيسبوك/Meta: المالك يمسح رمز QR مرة واحدة من لوحة الإدارة، وبعدها الموقع يستقبل رسائل
// توثيق الشركات ويرد عليها وحده. هذه طريقة غير رسمية: واتساب قد يقيّد الرقم، لذلك لا نبدأ محادثات أبدًا —
// نرد فقط على من راسلنا برسالة توثيق، ورد واحد على الأكثر.

const LINK_WINDOW_MS = 3 * 60_000; // مهلة مسح QR أو إدخال رمز الربط
const CREDS_KEY = 'creds';

const state = {
  status: config.whatsappLink.enabled ? 'unlinked' : 'off', // off | unlinked | linking | connecting | connected
  qr: null, // صورة QR (data URL) أثناء الربط فقط
  pairingCode: null,
  number: null,
  name: null,
  connectedAt: null,
  error: null, // logged_out | link_timeout | connection_replaced | forbidden | pairing_failed | start_failed
};

let sock = null;
let auth = null; // مفاتيح الجلسة في الذاكرة (نفس الكائن عبر إعادة الاتصال حتى لا نفقد تحديثًا لم يُحفظ بعد)
let generation = 0; // كل اتصال جديد يُبطل أحداث الاتصال السابق
let reconnectTimer = null;
let linkTimer = null;
let linkingPhone = null; // لطريقة "رمز الربط": يبقى طوال مهلة الربط حتى لو جددنا الاتصال
let retries = 0;
let replaced = { count: 0, at: 0 };
let incomingHandler = null;
let lostHandler = null;
let baileys = null;

// آخر الرسائل المرسلة: تطلبها المكتبة لإعادة الإرسال إن تعذر فك تشفيرها عند المستلم
const sentCache = new Map();

const lib = async () => (baileys ??= await import('baileys'));
const fail = (code) => Object.assign(new Error(code), { code });

/** الرسائل الواردة تُمرر لهذه الدالة: ({ phone, text, senderKey }) => { reply } */
export function onWhatsappMessage(fn) {
  incomingHandler = fn;
}

/** يُستدعى عند انفصال الرقم نهائيًا (حذفه من الأجهزة المرتبطة أو تقييده) */
export function onWhatsappLinkLost(fn) {
  lostHandler = fn;
}

export function whatsappLinkStatus() {
  return { ...state, available: config.whatsappLink.enabled, recent: [...recent] };
}

/** رقم واتساب المربوط بصيغة wa.me (أرقام فقط) — فقط وهو متصل فعلًا */
export function linkedWhatsappNumber() {
  return state.status === 'connected' && state.number ? state.number.replace(/^\+/, '') : '';
}

function setState(patch) {
  Object.assign(state, patch);
}

// ——— تخزين مفاتيح الجلسة في PostgreSQL مشفرة ———
async function clearAuth() {
  auth = null;
  await sql`DELETE FROM whatsapp_link_state`;
}

async function loadCreds(B) {
  const [row] = await sql`SELECT value FROM whatsapp_link_state WHERE key = ${CREDS_KEY}`;
  if (!row) return null;
  try {
    return JSON.parse(decrypt(row.value), B.BufferJSON.reviver);
  } catch {
    // تغيّر SECRET_KEY أو تلفت البيانات: يلزم ربط جديد
    log.warn('whatsapp-link: saved session could not be decrypted — link the number again from the admin panel');
    return null;
  }
}

// الجلسة "مربوطة" فقط بعد مسح QR/إدخال الرمز بنجاح (عندها يُعرف رقم الحساب)
const isLinkedCreds = (creds) => !!creds?.me?.id;

async function dbAuthState(B) {
  const decode = (value) => JSON.parse(decrypt(value), B.BufferJSON.reviver);
  const encode = (value) => encrypt(JSON.stringify(value, B.BufferJSON.replacer));
  const creds = (await loadCreds(B)) ?? B.initAuthCreds();
  const keys = {
    get: async (type, ids) => {
      const out = Object.fromEntries(ids.map((id) => [id, null]));
      if (!ids.length) return out;
      const rows = await sql`SELECT key, value FROM whatsapp_link_state WHERE key IN ${sql(ids.map((id) => `${type}:${id}`))}`;
      for (const r of rows) {
        try {
          let value = decode(r.value);
          if (type === 'app-state-sync-key' && value) value = B.proto.Message.AppStateSyncKeyData.fromObject(value);
          out[r.key.slice(type.length + 1)] = value;
        } catch {
          /* مفتاح تالف = كأنه غير موجود */
        }
      }
      return out;
    },
    set: async (data) => {
      await sql.begin(async (tx) => {
        for (const type of Object.keys(data)) {
          for (const [id, value] of Object.entries(data[type] || {})) {
            const key = `${type}:${id}`;
            if (value) {
              await tx`
                INSERT INTO whatsapp_link_state (key, value) VALUES (${key}, ${encode(value)})
                ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`;
            } else {
              await tx`DELETE FROM whatsapp_link_state WHERE key = ${key}`;
            }
          }
        }
      });
    },
  };
  const saveCreds = () => sql`
    INSERT INTO whatsapp_link_state (key, value) VALUES (${CREDS_KEY}, ${encode(creds)})
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`;
  return { creds, keys: B.makeCacheableSignalKeyStore(keys, quietLogger), saveCreds };
}

// سجل المكتبة كثير التفاصيل: نمرره لمستوى debug فقط (لا يظهر في التشغيل العادي)
const quietLogger = {
  level: 'warn',
  child() {
    return quietLogger;
  },
  trace() {},
  debug() {},
  info() {},
  warn(obj, msg) {
    log.debug(`whatsapp-link: ${msg || (typeof obj === 'string' ? obj : 'warning')}`);
  },
  error(obj, msg) {
    log.debug(`whatsapp-link: ${msg || (typeof obj === 'string' ? obj : 'error')}`, { error: obj?.err?.message || obj?.error?.message });
  },
};

const statusCodeOf = (err) => err?.output?.statusCode ?? err?.statusCode;

function messageText(B, message) {
  const m = B.normalizeMessageContent(message);
  return m?.conversation || m?.extendedTextMessage?.text || m?.imageMessage?.caption || '';
}

/** بصمة أو صورة ← { kind, buffer } (أو null لو أكبر من الحد أو ما نزلت) */
async function messageMedia(B, s, msg) {
  const m = B.normalizeMessageContent(msg.message);
  const kind = m?.audioMessage ? 'voice' : m?.imageMessage ? 'photo' : null;
  if (!kind) return null;
  const size = Number((m.audioMessage || m.imageMessage).fileLength || 0);
  if (size > (kind === 'voice' ? 4 : 8) * 1024 * 1024) return null;
  try {
    const buffer = await B.downloadMediaMessage(msg, 'buffer', {}, { logger: undefined, reuploadRequest: s.updateMediaMessage });
    return buffer?.length ? { kind, buffer } : null;
  } catch {
    return null;
  }
}

/** رقم المرسل الحقيقي (+966...) من بيانات واتساب نفسه — لا يمكن للمرسل تزويره */
async function senderPhone(B, s, key) {
  let pn = null;
  if (B.isPnUser(key.remoteJid)) pn = key.remoteJid;
  else if (key.remoteJidAlt && B.isPnUser(key.remoteJidAlt)) pn = key.remoteJidAlt;
  else if (B.isLidUser(key.remoteJid)) pn = await s.signalRepository?.lidMapping?.getPNForLID(key.remoteJid).catch(() => null);
  const user = pn ? B.jidDecode(pn)?.user : null;
  return user && /^\d{8,15}$/.test(user) ? `+${user}` : null;
}

// آخر محاولات التوثيق (في الذاكرة فقط) — تظهر في لوحة الإدارة لمعرفة سبب عدم توثيق رسالة
const recent = [];
const maskPhone = (p) => (p ? `${p.slice(0, 4)}•••${p.slice(-3)}` : null);
function remember(entry) {
  recent.unshift({ at: new Date(), ...entry });
  recent.length = Math.min(recent.length, 8);
}

/** محادثة "أنت" (المالك يراسل نفسه من الجوال المربوط) */
const isSelfChat = (B, s, jid) => !!s.user && (B.areJidsSameUser(jid, s.user.id) || (!!s.user.lid && B.areJidsSameUser(jid, s.user.lid)));

async function handleUpsert(B, s, gen, { messages, type }) {
  if (type !== 'notify' || !incomingHandler) return;
  for (const msg of messages) {
    if (gen !== generation) return;
    const key = msg.key || {};
    if (!msg.message) continue;
    if (!(B.isPnUser(key.remoteJid) || B.isLidUser(key.remoteJid))) continue; // لا مجموعات ولا حالات ولا قنوات
    // رسائلنا لغيرنا لا تعنينا؛ رسالة المالك لنفسه نشرح له أنها لن توثّق شركة (أشهر خطأ عند التجربة)
    const self = !!key.fromMe && isSelfChat(B, s, key.remoteJid);
    if (key.fromMe && !self) continue;
    const sentAt = Number(msg.messageTimestamp) * 1000;
    if (sentAt && Date.now() - sentAt > 3 * 24 * 60 * 60_000) continue;
    const text = messageText(B, msg.message);
    const media = text && !msg.message?.imageMessage ? null : await messageMedia(B, s, msg);
    if (!text && !media) continue;
    try {
      const phone = self ? null : await senderPhone(B, s, key);
      const { result, reply } = await incomingHandler({ phone, text, senderKey: key.remoteJid, self, media });
      if (result !== 'ignored') remember({ from: self ? 'self' : maskPhone(phone) || 'hidden', result });
      if (reply) {
        await s.readMessages([key]).catch(() => {});
        await sendText(key.remoteJid, reply, { quoted: msg });
      }
    } catch (err) {
      log.error('whatsapp-link: failed to handle a message', { err });
    }
  }
}

function scheduleReconnect(delayMs) {
  clearTimeout(reconnectTimer);
  reconnectTimer = setTimeout(connectSafe, delayMs);
  reconnectTimer.unref?.();
}

function closeSocket() {
  generation++;
  clearTimeout(reconnectTimer);
  const s = sock;
  sock = null;
  if (s) {
    try {
      s.end(undefined);
    } catch {
      /* already closed */
    }
  }
}

function endLinking() {
  clearTimeout(linkTimer);
  linkTimer = null;
  linkingPhone = null;
}

async function connect() {
  const B = await lib();
  closeSocket();
  const gen = generation;
  auth ??= await dbAuthState(B);
  const linking = !isLinkedCreds(auth.creds);
  if (linking && !linkTimer) {
    // لا ربط جارٍ من لوحة الإدارة: لا نعرض QR لأحد
    setState({ status: 'unlinked', qr: null, pairingCode: null });
    return;
  }
  const { version } = await B.fetchLatestWaWebVersion({ signal: AbortSignal.timeout(8_000) });
  if (gen !== generation) return;
  setState({ status: linking ? 'linking' : 'connecting', qr: null, pairingCode: null });

  const current = auth;
  const s = B.makeWASocket({
    version,
    auth: { creds: current.creds, keys: current.keys },
    logger: quietLogger,
    // الموقع لا يظهر "متصل" فتظل إشعارات واتساب تصل لجوال المالك عادي
    markOnlineOnConnect: false,
    syncFullHistory: false,
    shouldSyncHistoryMessage: () => false,
    getMessage: async (k) => sentCache.get(k.id),
  });
  sock = s;
  let pairingRequested = false;

  s.ev.on('creds.update', () => current.saveCreds().catch((err) => log.error('whatsapp-link: saving session failed', { err })));
  s.ev.on('messages.upsert', (event) => handleUpsert(B, s, gen, event));
  s.ev.on('connection.update', async (u) => {
    if (gen !== generation) return;
    if (u.qr && state.status === 'linking') {
      if (linkingPhone) {
        if (!pairingRequested) {
          pairingRequested = true;
          try {
            const code = await s.requestPairingCode(linkingPhone);
            if (gen === generation) setState({ pairingCode: code, qr: null, error: null });
          } catch (err) {
            log.warn('whatsapp-link: pairing code request failed', { message: err.message });
            if (gen === generation) setState({ error: 'pairing_failed' });
          }
        }
      } else {
        const qr = await QRCode.toDataURL(u.qr, { margin: 1, width: 300 });
        if (gen === generation) setState({ qr, error: null });
      }
    }
    if (u.connection === 'open') {
      endLinking();
      retries = 0;
      const user = B.jidDecode(s.user?.id)?.user;
      setState({
        status: 'connected', qr: null, pairingCode: null, error: null,
        number: user ? `+${user}` : null, name: s.user?.name || s.user?.verifiedName || null, connectedAt: new Date(),
      });
      log.info('WhatsApp: linked number connected — company numbers are verified automatically');
    }
    if (u.connection !== 'close') return;

    const code = statusCodeOf(u.lastDisconnect?.error);
    if (sock === s) sock = null;
    const wasLinking = state.status === 'linking';
    // طبيعي مباشرة بعد مسح QR: واتساب يطلب إعادة الاتصال بالجلسة الجديدة
    if (code === B.DisconnectReason.restartRequired) return scheduleReconnect(0);
    if (code === B.DisconnectReason.loggedOut || code === B.DisconnectReason.forbidden) {
      endLinking();
      await clearAuth().catch(() => {});
      const reason = code === B.DisconnectReason.forbidden ? 'forbidden' : 'logged_out';
      setState({ status: 'unlinked', qr: null, pairingCode: null, number: null, name: null, connectedAt: null, error: wasLinking ? 'link_timeout' : reason });
      if (!wasLinking) {
        log.warn(`WhatsApp: linked number disconnected (${reason}) — automatic verification stopped until it is linked again`);
        lostHandler?.(reason);
      }
      return;
    }
    if (code === B.DisconnectReason.connectionReplaced) {
      // نسخة أخرى فتحت نفس الجلسة (مثلًا لحظة تحديث الموقع على الاستضافة): نعيد المحاولة مرتين ثم نتوقف حتى لا نتنافس معها
      const now = Date.now();
      replaced = now - replaced.at < 10 * 60_000 ? { count: replaced.count + 1, at: now } : { count: 1, at: now };
      if (replaced.count <= 2) {
        setState({ status: 'connecting' });
        return scheduleReconnect(90_000);
      }
      setState({ status: 'unlinked', qr: null, error: 'connection_replaced' });
      log.warn('WhatsApp: session opened elsewhere — this server stopped its link (run one copy of the site, or set WHATSAPP_LINK=false on the others)');
      return;
    }
    if (wasLinking) {
      // انتهت صلاحية رمز QR: رمز جديد ما دامت مهلة الربط قائمة
      if (linkTimer) return scheduleReconnect(1_000);
      return setState({ status: 'unlinked', qr: null, pairingCode: null });
    }
    setState({ status: 'connecting' });
    retries += 1;
    scheduleReconnect(Math.min(60_000, 2_000 * 2 ** Math.min(retries, 5)));
  });
}

function connectSafe() {
  return connect().catch((err) => {
    log.error('whatsapp-link: could not connect', { err });
    if (state.status === 'linking') {
      endLinking();
      setState({ status: 'unlinked', qr: null, pairingCode: null, error: 'start_failed' });
    } else if (auth && isLinkedCreds(auth.creds)) {
      // خطأ شبكة مؤقت مع جلسة صالحة: نحاول لاحقًا
      setState({ status: 'connecting' });
      retries += 1;
      scheduleReconnect(Math.min(60_000, 2_000 * 2 ** Math.min(retries, 5)));
    }
  });
}

async function sendText(jid, text, options = {}) {
  if (!sock) throw fail('whatsapp_not_linked');
  const sent = await sock.sendMessage(jid, { text }, options);
  if (sent?.key?.id) {
    sentCache.set(sent.key.id, sent.message);
    if (sentCache.size > 200) sentCache.delete(sentCache.keys().next().value);
  }
  return sent;
}

// ——— واجهة لوحة الإدارة ———

/** يبدأ الربط: QR (افتراضي) أو رمز ربط من 8 حروف إن أُعطي رقم الجوال */
export async function startWhatsappLinking({ phone } = {}) {
  if (!config.whatsappLink.enabled) throw fail('whatsapp_link_disabled');
  if (state.status === 'connected') throw fail('already_linked');
  const pairingPhone = phone ? toWhatsappNumber(phone) : null;
  if (phone && !pairingPhone) throw fail('invalid_phone');
  closeSocket();
  endLinking();
  await clearAuth();
  setState({ status: 'linking', qr: null, pairingCode: null, number: null, name: null, connectedAt: null, error: null });
  linkingPhone = pairingPhone;
  linkTimer = setTimeout(async () => {
    linkTimer = null;
    linkingPhone = null;
    if (state.status !== 'linking') return;
    closeSocket();
    await clearAuth().catch(() => {});
    setState({ status: 'unlinked', qr: null, pairingCode: null, error: 'link_timeout' });
  }, LINK_WINDOW_MS);
  linkTimer.unref?.();
  await connectSafe();
  return whatsappLinkStatus();
}

/** يلغي الربط (أو الربط الجاري): يحذف الجهاز من واتساب الجوال إن أمكن ويمسح مفاتيح الجلسة */
export async function unlinkWhatsapp() {
  endLinking();
  const s = sock;
  if (s && state.status === 'connected') {
    generation++; // لا نعالج حدث الإغلاق الناتج كأنه انقطاع
    await s.logout().catch(() => {});
  }
  closeSocket();
  await clearAuth();
  setState({ status: config.whatsappLink.enabled ? 'unlinked' : 'off', qr: null, pairingCode: null, number: null, name: null, connectedAt: null, error: null });
  return whatsappLinkStatus();
}

/** رسالة تجريبية لرقم المالك نفسه (محادثة "مراسلة نفسك") — لا تراسل أي رقم آخر */
export async function sendWhatsappLinkTest() {
  if (state.status !== 'connected' || !sock?.user?.id) throw fail('whatsapp_not_linked');
  const B = await lib();
  await sendText(B.jidNormalizedUser(sock.user.id), '✅ رسالة تجريبية من فزعة: الربط شغّال، والموقع بيوثّق أرقام الشركات تلقائيًا.');
  return { ok: true };
}

/** عند تشغيل الخادم: يعيد الاتصال تلقائيًا إن كان الرقم مربوطًا من قبل */
export async function initWhatsappLink() {
  if (!config.whatsappLink.enabled) return;
  try {
    const B = await lib();
    const creds = await loadCreds(B);
    if (!isLinkedCreds(creds)) {
      // بقايا ربط لم يكتمل
      if (creds) await clearAuth();
      return;
    }
    await connectSafe();
  } catch (err) {
    log.error('whatsapp-link: init failed', { err });
  }
}

export function stopWhatsappLink() {
  endLinking();
  closeSocket();
}

// للاختبارات فقط: محاكاة رقم مربوط بدون اتصال حقيقي بواتساب
export function __setWhatsappLinkForTests(patch) {
  if (!config.isTest) throw new Error('test only');
  setState(patch);
}

// للاختبارات فقط: مخزن مفاتيح الجلسة (تشفير وحفظ واسترجاع من قاعدة البيانات)
export async function __authStateForTests() {
  if (!config.isTest) throw new Error('test only');
  const B = await lib();
  return { ...(await dbAuthState(B)), B, clear: clearAuth };
}
