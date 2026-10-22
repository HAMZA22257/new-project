import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import { Alert, Button, ErrorAlert, Modal, PasswordField, TextField } from './ui.jsx';
import { useI18n } from '../lib/i18n.jsx';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from '../lib/toast.jsx';
import { del } from '../lib/api.js';
import { fieldMessage } from '../lib/messages.js';

const WORD = 'احذف';

/** وش ينحذف بالضبط (يختلف حسب نوع الحساب) */
function whatGoes(role, tr) {
  if (role === 'company')
    return [
      tr('حسابك وصفحة شركتك (تختفي من الموقع ومن البحث)', 'Your account and company page (removed from the site and search)'),
      tr('الشعار وصور الأعمال ووثائق السجل التجاري والحساب البنكي', 'Logo, gallery photos, CR documents and bank account'),
      tr('الاشتراك يتلغى، وإعلاناتك في فزعة ماركت تنشال', 'Your subscription is cancelled and your Fazaa Market listings are removed'),
      tr('حسابات الفنيين التابعين لشركتك', 'Your technicians’ accounts'),
    ];
  if (role === 'staff')
    return [
      tr('اسمك وإيميلك وجوالك وكلمة المرور', 'Your name, email, mobile and password'),
      tr('الطلبات اللي معك ترجع للشركة توزعها', 'Jobs assigned to you go back to the company'),
    ];
  return [
    tr('اسمك وإيميلك وجوالك وكلمة المرور والدخول بجوجل', 'Your name, email, mobile, password and Google sign-in'),
    tr('عناوينك ومفضلتك وإشعاراتك وتنبيهاتك', 'Your addresses, saved companies, notifications and alerts'),
    tr('الصور اللي رفعتها (المحادثات والتقييمات وصور المشكلة)', 'Photos you uploaded (chats, reviews, request photos)'),
  ];
}

/** حذف الحساب نهائيًا — لكل الحسابات ما عدا الإدارة */
export default function DeleteAccount() {
  const { tr, locale } = useI18n();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  if (!user || user.role === 'admin') return null;

  async function run(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      // بدون كلمة مرور (مثل اللي سجّل بجوجل): الخادم يطلب رمز تأكيد، ونافذة الرمز تطلع تلقائيًا
      await del('/me', password ? { password } : {});
      await logout().catch(() => {});
      navigate('/', { replace: true });
      toast.success(tr('انحذف حسابك نهائيًا. نتمنى نشوفك مرة ثانية 💚', 'Your account was deleted permanently.'));
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  const close = () => {
    if (busy) return;
    setOpen(false);
    setPassword('');
    setWord('');
    setError(null);
  };
  return (
    <section className="panel border-red-200! p-5 sm:p-6">
      <h2 className="text-lg font-bold text-red-700">{tr('حذف الحساب نهائيًا', 'Delete account permanently')}</h2>
      <p className="mt-1 text-slate-600">
        {user.role === 'company'
          ? tr('مو بس تسجيل خروج: حسابك وصفحة شركتك ينحذفون بالكامل.', 'Not just signing out: your account and company page are deleted completely.')
          : tr('مو بس تسجيل خروج: حسابك وكل بياناتك الشخصية تنحذف بالكامل.', 'Not just signing out: your account and all your personal data are deleted completely.')}
      </p>
      <Button variant="danger-soft" className="mt-4" onClick={() => setOpen(true)}>
        <Trash2 className="size-4" /> {tr('احذف حسابي', 'Delete my account')}
      </Button>

      <Modal
        open={open}
        onClose={close}
        title={tr('تأكيد حذف الحساب', 'Confirm deletion')}
        footer={
          <>
            <Button variant="secondary" onClick={close} disabled={busy}>{tr('إلغاء', 'Cancel')}</Button>
            <Button variant="danger" type="submit" form="delete-account-form" loading={busy} disabled={word.trim() !== WORD}>
              {tr('احذف نهائيًا', 'Delete permanently')}
            </Button>
          </>
        }
      >
        <form id="delete-account-form" onSubmit={run} className="space-y-4">
          <Alert tone="error" title={tr('ما تقدر ترجع عن هذا', 'This cannot be undone')}>
            <ul className="mt-1 list-disc space-y-1 ps-5">
              {whatGoes(user.role, tr).map((t) => <li key={t}>{t}</li>)}
            </ul>
          </Alert>
          <p className="text-sm text-slate-600">
            {tr('الطلبات والتقييمات القديمة تبقى عند الطرف الثاني باسم "مستخدم محذوف" بدون أي رقم أو عنوان. وتقدر تسجل من جديد بنفس الإيميل متى ما حبيت.', 'Old requests and reviews stay with the other side as “Deleted user”, with no phone or address. You can sign up again with the same email any time.')}
          </p>
          <ErrorAlert error={error} />
          <PasswordField
            label={tr('كلمة المرور', 'Password')}
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={error?.fields?.password ? fieldMessage(error.fields.password, locale) : undefined}
            hint={tr('سجّلت بجوجل؟ خلها فاضية ونرسل لك رمز تأكيد على الإيميل.', 'Signed up with Google? Leave it empty and we’ll email you a confirmation code.')}
          />
          <TextField label={tr(`اكتب كلمة "${WORD}" للتأكيد`, `Type "${WORD}" to confirm`)} value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" />
        </form>
      </Modal>
    </section>
  );
}
