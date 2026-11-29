// حدود السعودية (نفس حدود الخادم للإحداثيات)
export const SAUDI_BOUNDS = [[15, 34], [33, 57]];

export const mapsLink = ({ lat, lng }) => `https://www.google.com/maps?q=${lat},${lng}`;

/**
 * يطلّع الإحداثيات من رابط خرائط جوجل (أو «24.71, 46.67» منسوخة). يرجّع null لو ما لقى شي أو المكان برا السعودية.
 * الرابط المختصر (maps.app.goo.gl) ما فيه إحداثيات.
 */
export function parseMapsLink(text) {
  let s = String(text ?? '').trim();
  try {
    s = decodeURIComponent(s);
  } catch {
    // نص فيه % لحاله
  }
  const num = String.raw`(-?\d{1,3}(?:\.\d+)?)`;
  const pair = num + String.raw`\s*,[\s+]*` + num;
  // !3d!4d = دبوس المكان نفسه، و @ = وسط الشاشة، فالدبوس أول
  const found = s.match(new RegExp(`!3d${num}!4d${num}`))
    || s.match(new RegExp(String.raw`(?:[?&](?:q|query|ll|destination)=(?:loc:)?|/(?:search|place|dir)/)` + pair))
    || s.match(new RegExp(`@${pair}`))
    || s.match(new RegExp(`^${pair}$`));
  if (!found) return null;
  const lat = Math.round(Number(found[1]) * 1e6) / 1e6;
  const lng = Math.round(Number(found[2]) * 1e6) / 1e6;
  const [[south, west], [north, east]] = SAUDI_BOUNDS;
  return lat >= south && lat <= north && lng >= west && lng <= east ? { lat, lng } : null;
}
