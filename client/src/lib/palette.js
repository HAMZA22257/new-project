// ألوان متناسقة مشتقة من نسيج السدو (نخيل، أحمر، نيلي، زعفران، رملي، فيروزي) — أسماء الأصناف كاملة حتى يلتقطها Tailwind
export const TONES = [
  { solid: 'bg-brand-600', soft: 'bg-brand-50', text: 'text-brand-800', icon: 'text-brand-600', ring: 'ring-brand-100', border: 'hover:border-brand-300', grad: 'from-brand-400 to-brand-700' },
  { solid: 'bg-coral-500', soft: 'bg-coral-50', text: 'text-coral-700', icon: 'text-coral-600', ring: 'ring-coral-100', border: 'hover:border-coral-300', grad: 'from-coral-400 to-coral-700' },
  { solid: 'bg-ink-700', soft: 'bg-ink-50', text: 'text-ink-700', icon: 'text-ink-700', ring: 'ring-ink-100', border: 'hover:border-ink-200', grad: 'from-ink-500 to-ink-900' },
  { solid: 'bg-accent-500', soft: 'bg-accent-50', text: 'text-accent-800', icon: 'text-accent-600', ring: 'ring-accent-100', border: 'hover:border-accent-400', grad: 'from-accent-400 to-accent-600' },
  { solid: 'bg-teal-600', soft: 'bg-teal-50', text: 'text-teal-800', icon: 'text-teal-600', ring: 'ring-teal-100', border: 'hover:border-teal-300', grad: 'from-teal-400 to-teal-700' },
  { solid: 'bg-sand-500', soft: 'bg-sand-50', text: 'text-sand-700', icon: 'text-sand-700', ring: 'ring-sand-100', border: 'hover:border-sand-500', grad: 'from-sand-500 to-sand-700' },
];

export function tone(index) {
  return TONES[Math.abs(index) % TONES.length];
}

/** لون ثابت لكل اسم (لصور الشركات التي لا تملك شعارًا) */
export function toneFor(text) {
  let h = 0;
  for (const ch of String(text || '')) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return tone(h);
}
