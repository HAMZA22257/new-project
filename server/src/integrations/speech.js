import { config } from '../config.js';
import { log } from '../lib/logger.js';

// "مساعد فزعة" يفهم البصمات: Claude ما يسمع صوت، فنفرّغ البصمة لنص بخدمة تفريغ بواجهة OpenAI
// (POST {STT_BASE_URL}/audio/transcriptions) — Groq افتراضيًا، أو OpenAI بتغيير STT_BASE_URL و STT_MODEL.
// البصمة ما تنحفظ عندنا: تروح للتفريغ وبس.

export const speechStatus = () => ({ configured: !!config.stt.apiKey, model: config.stt.model });

// كلمات تساعد التفريغ يكتب أسماء الخدمات صح باللهجة
const HINT = 'فزعة، سباك، كهربائي، فني مكيفات، تنظيف، نقل عفش، مكافحة حشرات، سطحة، بنشر، الرياض، جدة، الدمام، أبي، أبغى، الحين';

/** نص البصمة، أو null لو ما فيه مفتاح أو صار خطأ */
export async function transcribe(buffer, mime, lang = 'ar') {
  if (!config.stt.apiKey) return null;
  const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
  const form = new FormData();
  form.append('file', new Blob([buffer], { type: mime }), `voice.${ext}`);
  form.append('model', config.stt.model);
  form.append('language', lang === 'en' ? 'en' : lang === 'ur' ? 'ur' : 'ar');
  form.append('response_format', 'json');
  if (lang === 'ar') form.append('prompt', HINT);
  try {
    const res = await fetch(`${config.stt.baseUrl}/audio/transcriptions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.stt.apiKey}` },
      body: form,
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) {
      log.warn('assistant: voice transcription failed', { status: res.status });
      return null;
    }
    const text = String((await res.json())?.text || '').trim();
    return text || null;
  } catch (err) {
    log.warn('assistant: voice transcription error', { err: err?.message });
    return null;
  }
}
