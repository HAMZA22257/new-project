import crypto from 'node:crypto';
import { config } from '../config.js';
import { log } from '../lib/logger.js';

// تسجيل الدخول بحساب جوجل (OpenID Connect — Authorization Code + PKCE).
// الرمز يُستبدل من الخادم مباشرة مع جوجل عبر HTTPS، لذا نثق بـ id_token المستلم من نقطة جوجل نفسها
// (OpenID Connect Core §3.1.3.7) ونتحقق من: المُصدر، الجمهور، الصلاحية، nonce، وتأكيد البريد.

export function googleStatus() {
  return { configured: !!(config.google.clientId && config.google.clientSecret) };
}

export const googleRedirectUri = () => `${config.appUrl}/api/auth/google/callback`;

const b64url = (buf) => Buffer.from(buf).toString('base64url');

/** يجهز رابط جوجل + القيم السرية التي نحفظها في كوكي مشفر */
export function buildAuthRequest() {
  const state = b64url(crypto.randomBytes(24));
  const nonce = b64url(crypto.randomBytes(24));
  const verifier = b64url(crypto.randomBytes(48));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  const url = new URL(config.google.authUrl);
  url.search = new URLSearchParams({
    client_id: config.google.clientId,
    redirect_uri: googleRedirectUri(),
    response_type: 'code',
    scope: 'openid email profile',
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  }).toString();
  return { url: url.toString(), state, nonce, verifier };
}

/** يستبدل الرمز بهوية المستخدم ويتحقق منها. يعيد { sub, email, name } أو يرمي خطأ */
export async function exchangeCode(code, { verifier, nonce }) {
  const res = await fetch(config.google.tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({
      code,
      client_id: config.google.clientId,
      client_secret: config.google.clientSecret,
      redirect_uri: googleRedirectUri(),
      grant_type: 'authorization_code',
      code_verifier: verifier,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.id_token) {
    log.warn('google: token exchange failed', { status: res.status, error: body?.error });
    throw new Error('google_exchange_failed');
  }
  const [, payloadPart] = String(body.id_token).split('.');
  let claims;
  try {
    claims = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8'));
  } catch {
    throw new Error('google_bad_token');
  }
  const now = Math.floor(Date.now() / 1000);
  const issuerOk = claims.iss === 'https://accounts.google.com' || claims.iss === 'accounts.google.com';
  const audienceOk = Array.isArray(claims.aud) ? claims.aud.includes(config.google.clientId) : claims.aud === config.google.clientId;
  if (!issuerOk || !audienceOk || !(claims.exp > now) || claims.nonce !== nonce || !claims.sub) throw new Error('google_bad_token');
  if (!claims.email || claims.email_verified !== true) throw new Error('google_email_unverified');
  return {
    sub: String(claims.sub),
    email: String(claims.email).trim().toLowerCase(),
    name: String(claims.name || claims.given_name || claims.email.split('@')[0]).trim().slice(0, 80),
  };
}
