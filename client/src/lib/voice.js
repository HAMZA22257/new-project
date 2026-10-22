import { useEffect, useRef, useState } from 'react';
import { normalize } from './catalog.js';

// البحث بالصوت: المتصفح نفسه يحوّل الكلام لنص (كروم وسفاري وإيدج) — بدون أي خدمة خارجية من طرفنا.

const Recognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

export function voiceSupported() {
  return !!Recognition;
}

/** { supported, listening, start, stop } — onText(نص، نهائي؟) */
export function useVoiceInput({ lang = 'ar-SA', onText, onEnd }) {
  const [listening, setListening] = useState(false);
  const rec = useRef(null);
  const handlers = useRef({ onText, onEnd });
  handlers.current = { onText, onEnd };

  useEffect(() => () => rec.current?.abort?.(), []);

  function start() {
    if (!Recognition || listening) return;
    const r = new Recognition();
    r.lang = lang;
    r.interimResults = true;
    r.maxAlternatives = 1;
    r.continuous = false;
    let finalText = '';
    r.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) finalText += t;
        else interim += t;
      }
      handlers.current.onText?.((finalText || interim).trim(), !!finalText);
    };
    r.onerror = () => setListening(false);
    r.onend = () => {
      setListening(false);
      handlers.current.onEnd?.(finalText.trim());
    };
    rec.current = r;
    setListening(true);
    try {
      r.start();
    } catch {
      setListening(false);
    }
  }

  function stop() {
    rec.current?.stop?.();
  }

  return { supported: !!Recognition, listening, start, stop };
}

// كلمات ما تفيد البحث ("أبي"، "أحتاج"، "لو سمحت"...)
const FILLERS = ['ابي', 'ابغى', 'ابغي', 'نبي', 'نبغى', 'احتاج', 'محتاج', 'ابحث', 'دور', 'دورلي', 'عندي', 'ودي', 'لو', 'سمحت', 'واحد', 'شركه', 'شركة', 'محل', 'افضل', 'قريب', 'مني', 'الحين', 'عن', 'لي', 'في', 'ب', 'اريد', 'please', 'i', 'need', 'a', 'an', 'the', 'in', 'want', 'find', 'me'];
const FILLER_SET = new Set(FILLERS.map((w) => normalize(w)));

/**
 * يفهم الجملة المنطوقة: "أبي سباك في الرياض" ← { service: سباكة، city: الرياض، text: "سباك" }
 * services/cities من الكتالوج.
 */
export function understandSpeech(sentence, { services, cities }) {
  const n = normalize(sentence).replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  const city = cities.find((x) => n.includes(normalize(x.nameAr)) || (x.nameEn && n.includes(normalize(x.nameEn)))) || null;
  let rest = n;
  if (city) rest = rest.replace(normalize(city.nameAr), ' ').replace(normalize(city.nameEn || '-'), ' ');
  const words = rest.split(/\s+/).filter((w) => w && !FILLER_SET.has(w));
  const scoreOf = (s) => {
    const name = normalize(s.nameAr);
    const en = normalize(s.nameEn);
    let score = 0;
    for (const w of words) {
      if (w.length < 3) continue;
      const stem = w.replace(/^ال/, '');
      if (name === stem || en === w) score += 5;
      else if (name.includes(stem) || stem.includes(name)) score += 3;
      else if (stem.length >= 4 && name.split(' ').some((p) => p.replace(/^ال/, '').startsWith(stem.slice(0, 4)))) score += 2;
      else if (en.includes(w)) score += 2;
    }
    return score;
  };
  const ranked = services.map((s) => [s, scoreOf(s)]).filter(([, sc]) => sc >= 2).sort((a, b) => b[1] - a[1]);
  // تعادل في أعلى نتيجة: نخلي العميل يختار من الاقتراحات
  const service = ranked.length && (ranked.length === 1 || ranked[0][1] > ranked[1][1]) ? ranked[0][0] : null;
  return { service, city, text: words.join(' ') || n };
}
