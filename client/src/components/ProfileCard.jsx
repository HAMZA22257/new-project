import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, Building2, Camera, Lock, Trash2 } from 'lucide-react';
import { Badge, Button, cx } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from '../lib/toast.jsx';
import { useCatalog } from '../lib/catalog.js';
import { del, upload } from '../lib/api.js';
import { errorMessage } from '../lib/messages.js';
import { displayPhone, formatDate } from '../lib/format.js';

/** صورة الحساب: صورة حقيقية بدل أول حرف — وللشركة شعارها لو ما رفعت صورة */
export function UserAvatar({ user, size = 'size-9', className }) {
  const [failed, setFailed] = useState(null);
  if (user?.avatar && failed !== user.avatar) {
    // الشعار يبان كامل داخل الدائرة (ما ينقص من أطرافه) — الصورة الشخصية تملأ الدائرة
    const logo = user.avatar.includes('/logos/');
    return (
      <img
        src={user.avatar}
        alt=""
        onError={() => setFailed(user.avatar)}
        className={cx(size, 'shrink-0 rounded-full ring-2 ring-[var(--surface)]', logo ? 'border border-[var(--line)] bg-white object-contain p-[12%]' : 'object-cover', className)}
      />
    );
  }
  return (
    <span className={cx(size, 'flex shrink-0 items-center justify-center rounded-full bg-brand-100 font-bold text-brand-700', className)} aria-hidden="true">
      {String(user?.name || '?').trim().slice(0, 1)}
    </span>
  );
}

const ROLE = { customer: ['عميل', 'Customer'], company: ['حساب شركة', 'Business account'], staff: ['فني', 'Technician'], admin: ['الإدارة', 'Admin'] };

/** بطاقة "ملفي": الصورة وكل بيانات الحساب — الحساسة تنعرض بس (ما تتعدل من هنا) */
export default function ProfileCard() {
  const { tr, L, locale } = useI18n();
  const { user, setUser } = useAuth();
  const { cityById } = useCatalog();
  const toast = useToast();
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);

  async function pick(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) return toast.error(tr('الصورة كبيرة — الحد 6 ميجا', 'Photo too large — max 6 MB'));
    setBusy(true);
    try {
      const form = new FormData();
      form.append('photo', file);
      const res = await upload('/me/avatar', form);
      setUser(res.user);
      toast.success(tr('تمام، تغيّرت صورتك', 'Your photo was updated'));
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    setBusy(true);
    try {
      setUser((await del('/me/avatar')).user);
    } catch (err) {
      toast.error(errorMessage(err, locale));
    } finally {
      setBusy(false);
    }
  }

  const city = user.company?.cityId ? cityById(user.company.cityId) : null;
  const rows = [
    [tr('الإيميل', 'Email'), <bdi key="e" dir="ltr">{user.email}</bdi>, user.emailVerified && <Badge key="v" tone="green">{tr('مؤكد', 'Verified')}</Badge>, true],
    [tr('رقم الجوال', 'Mobile'), user.phone ? <bdi key="p" dir="ltr">{displayPhone(user.phone)}</bdi> : tr('ما انضاف للحين', 'Not added yet'), null, !!user.phone],
    [tr('طريقة الدخول', 'Sign-in'), user.googleSignIn ? tr('بحساب جوجل', 'With Google') : tr('بالإيميل وكلمة المرور', 'Email & password'), null, false],
    [tr('عضو من', 'Member since'), formatDate(user.createdAt, locale), null, false],
  ];
  if (user.company) {
    rows.push([tr('الشركة', 'Company'), user.company.name, null, false]);
    if (user.company.crNumber) rows.push([tr('السجل التجاري', 'Commercial registration'), <bdi key="cr" dir="ltr">{user.company.crNumber}</bdi>, null, true]);
    if (city) rows.push([tr('المدينة', 'City'), L(city), null, false]);
  }
  if (user.team) rows.push([tr('تشتغل مع', 'Works with'), user.team.name, null, false]);

  return (
    <section className="panel p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-4">
        <div className="relative">
          <UserAvatar user={user} size="size-20" className="text-3xl" />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={busy}
            className="absolute -bottom-1 -end-1 flex size-9 items-center justify-center rounded-full bg-brand-600 text-white shadow-md ring-2 ring-[var(--surface)] transition hover:bg-brand-700 disabled:opacity-60"
            aria-label={tr('غيّر الصورة', 'Change photo')}
          >
            <Camera className="size-4.5" />
          </button>
          <input ref={fileRef} type="file" accept="image/*" aria-label={tr('غيّر الصورة', 'Change photo')} className="sr-only" tabIndex={-1} onChange={pick} />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-xl font-bold">{user.name}</h2>
          <p className="text-slate-600">{tr(...(ROLE[user.role] || ROLE.customer))}</p>
          {user.hasOwnAvatar ? (
            <button type="button" onClick={remove} disabled={busy} className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-red-700 hover:underline">
              <Trash2 className="size-3.5" /> {tr('شيل الصورة', 'Remove photo')}
            </button>
          ) : (
            <p className="mt-1 text-sm text-slate-500">
              {user.company ? tr('حاليًا يظهر شعار شركتك — تقدر ترفع صورة خاصة بحسابك.', 'Your company logo shows for now — you can upload your own photo.') : tr('ارفع صورة لحسابك بدل الحرف.', 'Add a photo for your account instead of the letter.')}
            </p>
          )}
        </div>
        {user.company && (
          <Button variant="secondary" size="sm" to="/company/profile"><Building2 className="size-4" /> {tr('بيانات الشركة', 'Company details')}</Button>
        )}
      </div>
      <dl className="mt-5 grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {rows.map(([label, value, extra, locked]) => (
          <div key={label} className="rounded-2xl bg-[var(--mist)] px-4 py-3">
            <dt className="flex items-center gap-1.5 text-sm text-slate-500">
              {label} {locked && <Lock className="size-3.5" aria-label={tr('ما يتعدل من هنا', 'Not editable here')} />}
            </dt>
            <dd className="mt-0.5 flex flex-wrap items-center gap-2 font-semibold">{value} {extra}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 flex items-start gap-1.5 text-sm text-slate-500">
        <BadgeCheck className="mt-0.5 size-4 shrink-0" />
        {tr('البيانات اللي عليها قفل (الإيميل والجوال والسجل التجاري) ما تتعدل من هنا عشان أمان حسابك — كلّم فريق فزعة لو تبي تغيّرها.', 'Locked details (email, mobile, CR) can’t be edited here for your security — contact Fazaa support to change them.')}
        {user.company && <Link to="/company/profile" className="sr-only">{tr('بيانات الشركة', 'Company details')}</Link>}
      </p>
    </section>
  );
}
