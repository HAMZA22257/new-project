import { lazy, Suspense } from 'react';
import { Routes, Route } from 'react-router-dom';
import Layout, { ScrollToTop } from './components/Layout.jsx';
import { RequireAuth, GuestOnly } from './components/Guards.jsx';
import { PageLoader } from './components/ui.jsx';
import StepUpDialog from './components/StepUpDialog.jsx';
import Home from './pages/Home.jsx';
import Services from './pages/Services.jsx';
import NotFound from './pages/NotFound.jsx';

// الصفحة الرئيسية والخدمات تُحمّل فورًا؛ باقي الصفحات تُحمّل عند فتحها فقط (موقع أخف وأسرع في أول زيارة)
const named = (loader, name) => lazy(() => loader().then((m) => ({ default: m[name] })));
const loadAuth = () => import('./pages/Auth.jsx');
const loadStatic = () => import('./pages/Static.jsx');

const SearchPage = lazy(() => import('./pages/Search.jsx'));
const FaqPage = lazy(() => import('./pages/Faq.jsx'));
const BusinessPage = lazy(() => import('./pages/Business.jsx'));
const NowPage = lazy(() => import('./pages/Now.jsx'));
const ServiceLanding = lazy(() => import('./pages/ServiceLanding.jsx'));
const CompanyPage = lazy(() => import('./pages/Company.jsx'));
const ComparePage = lazy(() => import('./pages/Compare.jsx'));
const loadCity = () => import('./pages/CityPage.jsx');
const CityPage = lazy(loadCity);
const CitiesIndex = named(loadCity, 'CitiesIndex');
const BestPage = lazy(() => import('./pages/BestPage.jsx'));
const loadTips = () => import('./pages/Tips.jsx');
const TipsPage = lazy(loadTips);
const TipArticle = named(loadTips, 'TipArticle');
const HowItWorks = named(loadStatic, 'HowItWorks');
const About = named(loadStatic, 'About');
const Contact = named(loadStatic, 'Contact');
const Legal = named(loadStatic, 'Legal');
const Login = named(loadAuth, 'Login');
const Register = named(loadAuth, 'Register');
const ForgotPassword = named(loadAuth, 'ForgotPassword');
const ResetPassword = named(loadAuth, 'ResetPassword');
const VerifyEmail = named(loadAuth, 'VerifyEmail');
const AccountRoutes = lazy(() => import('./pages/account/AccountRoutes.jsx'));
const CompanyRoutes = lazy(() => import('./pages/company/CompanyRoutes.jsx'));
const AdminRoutes = lazy(() => import('./pages/admin/AdminRoutes.jsx'));
const MarketRoutes = lazy(() => import('./pages/market/MarketRoutes.jsx'));
const StaffRoutes = lazy(() => import('./pages/staff/StaffRoutes.jsx'));
const QuotePrint = lazy(() => import('./pages/QuotePrint.jsx'));

export default function App() {
  return (
    <>
      <ScrollToTop />
      <StepUpDialog />
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
          <Route path="/register" element={<GuestOnly><Register /></GuestOnly>} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          {/* عرض السعر للطباعة / PDF (بدون رأس وتذييل الموقع) */}
          <Route path="/print/quote/:ref" element={<RequireAuth><QuotePrint /></RequireAuth>} />

          <Route element={<Layout />}>
            <Route index element={<Home />} />
            <Route path="services" element={<Services />} />
            <Route path="services/:service" element={<ServiceLanding />} />
            <Route path="services/:service/:city" element={<ServiceLanding />} />
            <Route path="search" element={<SearchPage />} />
            <Route path="companies/:slug" element={<CompanyPage />} />
            <Route path="compare" element={<ComparePage />} />
            <Route path="cities" element={<CitiesIndex />} />
            <Route path="cities/:slug" element={<CityPage />} />
            <Route path="best/:service/:city" element={<BestPage />} />
            <Route path="how-it-works" element={<HowItWorks />} />
            <Route path="about" element={<About />} />
            <Route path="contact" element={<Contact />} />
            <Route path="faq" element={<FaqPage />} />
            <Route path="business" element={<BusinessPage />} />
            <Route path="now" element={<NowPage />} />
            <Route path="tips" element={<TipsPage />} />
            <Route path="tips/:slug" element={<TipArticle />} />
            <Route path="terms" element={<Legal kind="terms" />} />
            <Route path="privacy" element={<Legal kind="privacy" />} />
            <Route path="market/*" element={<MarketRoutes />} />
            <Route path="account/*" element={<RequireAuth><AccountRoutes /></RequireAuth>} />
            <Route path="company/*" element={<RequireAuth roles={['company']}><CompanyRoutes /></RequireAuth>} />
            <Route path="admin/*" element={<RequireAuth roles={['admin']}><AdminRoutes /></RequireAuth>} />
            <Route path="team/*" element={<RequireAuth roles={['staff']}><StaffRoutes /></RequireAuth>} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </Suspense>
    </>
  );
}
