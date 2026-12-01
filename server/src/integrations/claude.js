import Anthropic from '@anthropic-ai/sdk';
import { config } from '../config.js';
import { log } from '../lib/logger.js';

// Claude لـ"مساعد فزعة": يُستخدم بس لما قواعد المساعد ما تفهم الرسالة، والمفتاح موجود في ANTHROPIC_API_KEY.
// الرد دايمًا JSON بشكل ثابت (structured outputs) — فما نعتمد على تحليل نص حر.
// بدون مفتاح Claude: بديل مجاني بواجهة OpenAI (Groq افتراضيًا، config.ai.free) — نفس الدوال ونفس شكل الرد.

let client = null;
const getClient = () => (client ??= new Anthropic({ apiKey: config.ai.apiKey, timeout: 20_000, maxRetries: 1, ...(config.ai.baseUrl ? { baseURL: config.ai.baseUrl } : {}) }));

const provider = () => (config.ai.apiKey ? 'claude' : config.ai.free.apiKey ? 'free' : null);

/** provider: 'claude' أو 'free' (البديل المجاني) أو null */
// Gemini المجاني ذاكرته كبيرة (مليون توكن): ياخذ معرفة الموقع كاملة زي Claude، مو المختصرة اللي نرسلها لـ Groq
const roomy = () => /generativelanguage\.googleapis\.com/.test(config.ai.free.baseUrl);
export const aiStatus = () => {
  const p = provider();
  return { configured: !!p, provider: p, model: p === 'free' ? config.ai.free.model : config.ai.model, small: p === 'free' && !roomy() };
};

/** المهام في الخلفية (ترجمة، ملخص التقييمات): البديل المجاني حدّه بالدقيقة صغير — دفعة صغيرة ووقفة بين الطلبات عشان ما ياخذون من المساعد */
export const backgroundPace = (limit) => (provider() === 'free' ? { limit: Math.min(limit, 3), gapMs: Number(process.env.FREE_AI_GAP_MS ?? 8000) } : { limit, gapMs: 0 });
export const pause = (ms) => (ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : null);
const RETRY_MAX_S = 8;

// ——— البديل المجاني ———
// ما يضمن شكل JSON مثل Claude: نطلب JSON ونحط الشكل في التعليمات، ونقرا أول كائن في الرد
const jsonRule = (schema) => `\n\nAnswer with ONLY one JSON object (no other text) that matches this JSON Schema:\n${JSON.stringify(schema)}`;
const toOpenAi = (content) =>
  typeof content === 'string'
    ? content
    : content.map((b) => (b.type === 'image' ? { type: 'image_url', image_url: { url: `data:${b.source.media_type};base64,${b.source.data}` } } : { type: 'text', text: b.text }));

export function parseJsonReply(text) {
  const clean = String(text || '').replace(/<think>[\s\S]*?<\/think>/g, '');
  const start = clean.indexOf('{');
  const end = clean.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(clean.slice(start, end + 1));
  } catch {
    return null;
  }
}

// موديل زحمة/علّق: نتخطاه 3 دقايق ونبدأ بالاحتياطي على طول، بدل ما كل عميل ينتظره يعلّق من جديد
const cooling = new Map();
const COOL_MS = 3 * 60_000;
const ready = (m) => !(cooling.get(m) > Date.now());

async function freeJson({ system, messages, schema, maxTokens }) {
  const { apiKey, baseUrl, model, visionModel } = config.ai.free;
  const withImage = messages.some((m) => Array.isArray(m.content) && m.content.some((b) => b.type === 'image'));
  const used = withImage && visionModel ? visionModel : model;
  const body = {
    model: used,
    // Groq المجاني يرفض أي طلب max_tokens فيه فوق حد الدقيقة (1000) حتى لو الرد قصير — كان يكسر الصور وأغلب أسئلة الذكاء الاصطناعي
    max_tokens: Math.min(maxTokens, Number(process.env.FREE_AI_MAX_TOKENS) || (roomy() ? 2048 : 700)),
    // حرارة منخفضة: ردود ثابتة ومنطقية بدل جمل غريبة
    temperature: 0.3,
    // qwen يفكّر قبل الرد (<think>) ويصرف التوكنز والوقت — الرد قصير وما يحتاج تفكير، فيطلع أسرع وما ينقطع
    ...(/qwen/i.test(used) ? { reasoning_effort: 'none' } : {}),
    messages: [{ role: 'system', content: system + jsonRule(schema) }, ...messages.map((m) => ({ role: m.role, content: toOpenAi(m.content) }))],
    response_format: { type: 'json_object' },
  };
  // النص: موديل علّق أكثر من 12 ثانية ما ننتظره — نروح للاحتياطي (Gemini أحيانًا يعلّق وقت الزحمة). الصورة تستاهل انتظار أطول
  const timeoutMs = withImage ? (roomy() ? 15_000 : 25_000) : Number(process.env.FREE_AI_TIMEOUT_MS) || 12_000;
  const post = (b) =>
    fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(b),
      signal: AbortSignal.timeout(timeoutMs),
    });
  // انقطاع شبكة: نعيد مرة. علّق (timeout) أو فشل مرتين: null = نجرب الموديل اللي بعده
  const send = (b) => post(b).catch((err) => (err?.name === 'TimeoutError' ? null : pause(800).then(() => post(b)).catch(() => null)));
  try {
    // الموديل الأساسي زحمة/واقف/علّق أو ردّه انقطع: نجرب الاحتياطيين بالترتيب (حد كل موديل لحاله).
    // Gemini: الخفيف (flash-lite) آخر واحد — أقل زحمة من الكبار
    const fallbacks = [...new Set([process.env.FREE_AI_FALLBACK_MODEL ?? 'llama-3.3-70b-versatile', roomy() ? 'gemini-3.5-flash-lite' : ''])].filter((m) => m && m !== used);
    const busy = (r) => !r || (!r.ok && (r.status === 429 || r.status >= 500 || r.status === 404));
    // الصورة: الاحتياطي لازم يشوف صور — كل موديلات Gemini تشوف، أما Groq فالأساسي بس
    const solo = withImage && !roomy();
    const start = solo ? used : [used, ...fallbacks].find(ready) || used;
    const first = start === used ? body : { ...body, model: start, reasoning_effort: undefined };
    let res = await send(first);
    // بعض الموديلات ما تقبل إيقاف التفكير أو وضع JSON — نعيد بدونهم خطوة خطوة ونقرا الكائن من النص
    if (res?.status === 400 && first.reasoning_effort) res = await send({ ...first, reasoning_effort: undefined });
    if (res?.status === 400) res = await send({ ...first, reasoning_effort: undefined, response_format: undefined });
    // حد الدقيقة: لو قال "استنى ثواني قليلة" نستنى ونعيد مرة وحدة، وإلا يرد المساعد بالقواعد
    // الصورة تستاهل انتظار أطول (العميل شايف «أحلل الصورة…»)، والنص لين 8 ثواني
    let wait = res?.status === 429 ? Number(res.headers.get('retry-after')) : NaN;
    const errText = res?.status === 429 ? await res.text().catch(() => '') : '';
    if (!(wait > 0)) wait = Number(/try again in ([\d.]+)s/.exec(errText)?.[1]);
    if (wait > 0 && wait <= (withImage ? 25 : RETRY_MAX_S)) {
      await pause(wait * 1000);
      res = await send(first);
    }
    const tryFallback = async () => {
      if (solo) return null;
      for (const m of fallbacks.filter((x) => x !== start && ready(x))) {
        const r = await send({ ...body, model: m, reasoning_effort: undefined });
        if (r?.ok) return r;
        if (busy(r)) cooling.set(m, Date.now() + COOL_MS);
      }
      return null;
    };
    if (busy(res)) {
      cooling.set(start, Date.now() + COOL_MS);
      res = (await tryFallback()) || res;
    }
    if (!res) {
      log.warn('assistant: free AI timed out', { model: used });
      return null;
    }
    if (!res.ok) {
      if (res.status === 401) log.error('assistant: invalid free AI key (STT_API_KEY / FREE_AI_API_KEY)');
      else log.warn('assistant: free AI error', { status: res.status, err: ((await res.text().catch(() => '')) || errText).slice(0, 300) });
      return null;
    }
    let choice = (await res.json())?.choices?.[0];
    if (choice?.finish_reason === 'length') {
      const again = await tryFallback();
      choice = again ? (await again.json())?.choices?.[0] : null;
    }
    if (!choice || choice.finish_reason === 'length') return null;
    return parseJsonReply(choice.message?.content);
  } catch (err) {
    log.warn('assistant: free AI request failed', { err: err?.message });
    return null;
  }
}

async function freeReply(system, history) {
  const out = await freeJson({ system, messages: history, schema: REPLY_SCHEMA, maxTokens: 1024 });
  if (!out || typeof out.reply !== 'string' || !out.reply.trim()) return null;
  return { reply: out.reply.trim(), serviceSlug: String(out.serviceSlug || ''), citySlug: String(out.citySlug || ''), chips: Array.isArray(out.chips) ? out.chips : [], page: String(out.page || '') };
}

const REPLY_SCHEMA = {
  type: 'object',
  properties: {
    reply: { type: 'string' },
    serviceSlug: { type: 'string' },
    citySlug: { type: 'string' },
    // اقتراحات الرسالة الجاية (أزرار بضغطة)
    chips: { type: 'array', items: { type: 'string' } },
    // صفحة في الموقع يفتحها بزر ("" = لا شي)
    page: { type: 'string' },
  },
  required: ['reply', 'serviceSlug', 'citySlug', 'chips', 'page'],
  additionalProperties: false,
};

/** نص "reply" من JSON ناقص (يوصل حرف حرف): {"reply":"هلا وال ← هلا وال */
export function partialReply(json) {
  const m = /"reply"\s*:\s*"/.exec(json);
  if (!m) return '';
  let out = '';
  for (let i = m.index + m[0].length; i < json.length; i++) {
    const ch = json[i];
    if (ch === '"') break;
    if (ch !== '\\') {
      out += ch;
      continue;
    }
    const next = json[i + 1];
    if (next === undefined) break;
    if (next === 'u') {
      const hex = json.slice(i + 2, i + 6);
      if (hex.length < 4) break;
      out += String.fromCharCode(Number.parseInt(hex, 16));
      i += 5;
    } else {
      out += { n: '\n', t: '\t', r: '', b: '', f: '' }[next] ?? next;
      i += 1;
    }
  }
  return out;
}

const params = (system, history) => ({
  model: config.ai.model,
  max_tokens: 4096,
  system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
  messages: history,
  output_config: { effort: 'low', format: { type: 'json_schema', schema: REPLY_SCHEMA } },
});

function readReply(response) {
  if (response.stop_reason === 'refusal' || response.stop_reason === 'max_tokens') return null;
  const text = response.content.find((b) => b.type === 'text')?.text;
  if (!text) return null;
  const out = JSON.parse(text);
  return typeof out.reply === 'string' && out.reply.trim() ? out : null;
}

function logError(err) {
  if (err instanceof Anthropic.AuthenticationError) log.error('assistant: invalid ANTHROPIC_API_KEY');
  else if (err instanceof Anthropic.RateLimitError) log.warn('assistant: Claude rate limited');
  else if (err instanceof Anthropic.APIError) log.warn('assistant: Claude error', { status: err.status });
  else log.warn('assistant: Claude request failed', { err: err?.message });
}

/** نفس askClaude، بس الرد يوصل أول بأول: onText(النص لين الحين) */
export async function streamClaude(system, history, onText) {
  if (provider() === 'free') {
    // البديل المجاني سريع: الرد كامل مرة وحدة
    const out = await freeReply(system, history);
    if (out) onText(out.reply);
    return out;
  }
  if (!config.ai.apiKey) return null;
  try {
    const stream = getClient().messages.stream(params(system, history));
    let json = '';
    let shown = 0;
    stream.on('text', (delta) => {
      json += delta;
      const reply = partialReply(json);
      if (reply.length > shown) {
        shown = reply.length;
        onText(reply);
      }
    });
    return readReply(await stream.finalMessage());
  } catch (err) {
    logError(err);
    return null;
  }
}

/**
 * سؤال واحد لـ Claude. system ثابت (ينحفظ في الكاش)، و history آخر رسائل المحادثة.
 * يرجع { reply, serviceSlug, citySlug } أو null لو ما فيه مفتاح أو صار خطأ (المساعد يرجع للقواعد).
 */
export async function askClaude(system, history) {
  if (provider() === 'free') return freeReply(system, history);
  if (!config.ai.apiKey) return null;
  try {
    return readReply(await getClient().messages.create(params(system, history)));
  } catch (err) {
    logError(err);
    return null;
  }
}

/**
 * طلب عام بصيغة JSON ثابتة (ترجمة، فهم صورة، فحص هوية). content = نص أو كتل (صورة + نص).
 * يرجع الكائن، أو null لو ما فيه مفتاح أو صار خطأ (الميزة تتجاهل بهدوء).
 */
export async function askClaudeJson({ system, content, schema, maxTokens = 2048 }) {
  if (provider() === 'free') return freeJson({ system, messages: [{ role: 'user', content }], schema, maxTokens });
  if (!config.ai.apiKey) return null;
  try {
    const response = await getClient().messages.create({
      model: config.ai.model,
      max_tokens: maxTokens,
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content }],
      output_config: { effort: 'low', format: { type: 'json_schema', schema } },
    });
    if (response.stop_reason === 'refusal' || response.stop_reason === 'max_tokens') return null;
    const text = response.content.find((b) => b.type === 'text')?.text;
    return text ? JSON.parse(text) : null;
  } catch (err) {
    logError(err);
    return null;
  }
}
