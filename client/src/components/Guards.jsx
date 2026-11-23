import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { useAuth, homeFor, justSignedOut } from '../lib/auth.jsx';
import { PageLoader } from './ui.jsx';

// حماية الصفحات في الواجهة لتحسين التجربة فقط — الحماية الحقيقية في الخادم لكل طلب

export function RequireAuth({ children, roles }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <PageLoader />;
  if (!user && justSignedOut()) return <Navigate to="/" replace />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  // الحساب غير المؤكد يُكمل تأكيد بريده أولًا
  if (!user.emailVerified) return <Navigate to="/verify-email" replace state={{ next: location.pathname + location.search }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homeFor(user)} replace />;
  return children;
}

/** صفحات أصحاب الشركات العامة (الباقات وكيف تسجّل شركتك): العميل المسجّل يرجع لطلباته — الزائر يشوفها عادي */
export function NotForCustomers({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <PageLoader />;
  if (user?.role === 'customer') return <Navigate to="/account" replace />;
  return children;
}

/** صفحات الدخول والتسجيل: إذا كان المستخدم مسجلًا ننقله لوجهته المناسبة */
export function GuestOnly({ children }) {
  const { user, loading } = useAuth();
  const [params] = useSearchParams();
  if (loading) return <PageLoader />;
  if (user) {
    const fallback = homeFor(user);
    // الحساب غير المؤكد يؤكد بريده أولًا، وحساب الشركة الجديد يذهب لتسجيل الشركة
    const next = !user.emailVerified || (user.role === 'company' && !user.company) ? fallback : safeNext(params.get('next'), fallback);
    return <Navigate to={next} replace />;
  }
  return children;
}

/** يمنع إعادة التوجيه إلى مواقع خارجية (Open Redirect) */
export function safeNext(next, fallback = '/') {
  // المتصفح يتجاهل المسافات الخفية والشرطة المعكوسة: «/‌\t/موقع» ممكن يطلع برّه الموقع
  // eslint-disable-next-line no-control-regex
  if (typeof next !== 'string' || !next.startsWith('/') || next.startsWith('//') || /[\x00-\x1f\\]/.test(next)) return fallback;
  return next;
}
