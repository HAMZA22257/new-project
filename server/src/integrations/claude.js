import Anthropic from '@anthropic-ai/sdk';
import { config } from '../config.js';
import { log } from '../lib/logger.js';

// Claude لـ"مساعد فزعة": يُستخدم بس لما قواعد المساعد ما تفهم الرسالة، والمفتاح موجود في ANTHROPIC_API_KEY.
// الرد دايمًا JSON بشكل ثابت (structured outputs) — فما نعتمد على تحليل نص حر.

let client = null;
const getClient = () => (client ??= new Anthropic({ apiKey: config.ai.apiKey, timeout: 20_000, maxRetries: 1, ...(config.ai.baseUrl ? { baseURL: config.ai.baseUrl } : {}) }));
export const resetClaudeClient = () => {
  client = null;
};

export const aiStatus = () => ({ configured: !!config.ai.apiKey, model: config.ai.model });

const REPLY_SCHEMA = {
  type: 'object',
  properties: {
    reply: { type: 'string' },
    serviceSlug: { type: 'string' },
    citySlug: { type: 'string' },
  },
  required: ['reply', 'serviceSlug', 'citySlug'],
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
