import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import CompanyPage from './Company.jsx';
import { Wordmark } from '../components/Logo.jsx';
import { useI18n } from '../lib/i18n.jsx';

/*
  موقع الشركة الخاص (/s/اسم-الشركة أو اسم-الشركة.fazaaapp.com): صفحة الشركة لحالها —
  بدون قوائم فزعة ولا شركات ثانية — تحطه الشركة في انستقرام وقوقل ماب وبطاقة العمل. الطلب والدفع يمرون عن طريق فزعة.
*/
export default function MiniSite() {
  const { tr } = useI18n();
  return (
    <div className="flex min-h-dvh flex-col">
      <main id="main" className="flex-1">
        <CompanyPage mini />
      </main>
      <footer className="border-t border-[var(--line)] py-5">
        <div className="container-page flex flex-wrap items-center justify-between gap-3 text-sm text-slate-500">
          <span className="inline-flex items-center gap-1.5"><ShieldCheck className="size-4 text-brand-600" /> {tr('الطلب والدفع آمن عن طريق فزعة — شركة موثّقة', 'Requests and payments are protected by Fazaa — verified company')}</span>
          <Link to="/" className="inline-flex items-center gap-2" aria-label={tr('فزعة', 'Fazaa')}>{tr('بواسطة', 'Powered by')} <Wordmark className="h-5" /></Link>
        </div>
      </footer>
    </div>
  );
}
