import { createContext, useContext, useCallback, useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { get, post } from './api.js';
import { refreshPush, unlinkPush } from './push.js';
import { clearOfflineCache } from './offline.js';

const AuthContext = createContext(null);

// بيانات عامة لا تخص المستخدم — تبقى بعد تسجيل الخروج
const PUBLIC_QUERIES = new Set(['site-settings', 'catalog', 'market-meta']);

// وقت الخروج: الصفحة المحمية اللي كان فيها يوديه للرئيسية مو لصفحة الدخول (عشان ما يدخل أحد بعده على صفحته)
let signedOutAt = 0;
export const justSignedOut = () => Date.now() - signedOutAt < 5000;

export function AuthProvider({ children }) {
  const qc = useQueryClient();
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['me'],
    queryFn: () => get('/auth/me'),
    // تعثّر لحظي في الخادم أو القاعدة (500/بدون اتصال) وقت فتح الموقع: نصبر ونعيد بدل ما نعتبره «مو مسجّل»
    // ونطرده لصفحة الدخول — كان يصير مرة ويرجع طبيعي بعد التحديث. (401/403 = مو مسجّل فعلًا، بدون إعادة)
    retry: (count, err) => count < 6 && (err?.status === 0 || err?.status >= 500),
    retryDelay: (n) => Math.min(1000 * 2 ** n, 6000),
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });

  const user = data?.user ?? null;

  const setUser = useCallback((u) => qc.setQueryData(['me'], { user: u }), [qc]);

  // رقم الإشعارات اللي ما انقرت على أيقونة التطبيق المثبّت (مثل التطبيقات العادية)
  const unread = user?.unreadNotifications || 0;
  useEffect(() => {
    if (!('setAppBadge' in navigator)) return;
    (unread ? navigator.setAppBadge(unread) : navigator.clearAppBadge()).catch(() => {});
  }, [unread]);

  // إشعارات الجوال: الجهاز اللي فعّلها قبل يرتبط بالحساب اللي دخل الحين
  const userId = user?.id;
  useEffect(() => {
    if (userId) refreshPush();
  }, [userId]);

  const login = useCallback(
    async (email, password, remember, turnstileToken) => {
      const res = await post('/auth/login', { email, password, remember, turnstileToken });
      if (res.mfaRequired) return { mfaRequired: true, emailSent: !!res.emailSent, emailAllowed: res.emailAllowed !== false, emailHint: res.emailHint };
      setUser(res.user);
      return { user: res.user };
    },
    [setUser]
  );

  const verifyMfa = useCallback(
    async (code) => {
      const res = await post('/auth/login/mfa', { code });
      setUser(res.user);
      return res.user;
    },
    [setUser]
  );

  // الخروج فوري في الواجهة: لا ننتظر الخادم، ونحذف البيانات الخاصة فقط ونُبقي العامة
  // (إعدادات الموقع والتصنيفات) حتى لا يُعاد تحميل الموقع كله ويومض.
  const logout = useCallback(async () => {
    // نفك ربط الجهاز بالحساب أول (عشان ما توصل إشعاراته لمن يستخدم الجهاز بعده)، ثم الخروج
    const request = unlinkPush().then(() => post('/auth/logout').catch(() => post('/auth/logout')));
    await qc.cancelQueries({ predicate: (q) => !PUBLIC_QUERIES.has(q.queryKey[0]) });
    signedOutAt = Date.now();
    setUser(null);
    clearOfflineCache();
    qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' && !PUBLIC_QUERIES.has(q.queryKey[0]) });
    await request.catch(() => {});
  }, [qc, setUser]);

  const value = useMemo(
    () => ({ user, loading: isLoading, login, verifyMfa, logout, setUser, refresh: refetch }),
    [user, isLoading, login, verifyMfa, logout, setUser, refetch]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}

/**
 * حساب عميل مسجّل دخول؟ العميل يشوف قسمين بس: طلباته وحاجاته، والخدمات والشركات —
 * بدون أي شي يخص أصحاب الشركات (باقات، اشتراكات، «سجّل شركتك»). الزائر يبقى يشوفها.
 */
export function useIsCustomer() {
  return useContext(AuthContext)?.user?.role === 'customer';
}

/**
 * الزائر والعميل ما يشوفون أي شي يخص أصحاب الشركات (طلب المالك 2026-11-28): الشركات والفنيين
 * يدخلون من روابطهم الخاصة (/company-login و /tech-login). يظهر بس لحساب شركة أو فني أو إدارة.
 */
export function useHideBusiness() {
  return !['company', 'staff', 'admin'].includes(useContext(AuthContext)?.user?.role);
}

/** المسار الافتراضي بعد تسجيل الدخول حسب نوع الحساب */
export function homeFor(user) {
  if (!user) return '/';
  if (!user.emailVerified) return '/verify-email';
  if (user.role === 'admin') return user.mfaSetupRequired ? '/account/security' : '/admin';
  if (user.role === 'company') return user.company ? '/company' : '/company/onboarding';
  if (user.role === 'staff') return '/team';
  return '/account';
}
