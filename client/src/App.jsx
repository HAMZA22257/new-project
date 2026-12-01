import { Suspense } from 'react';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import { Routes, Route } from 'react-router-dom';
import Layout, { ScrollToTop } from './components/Layout.jsx';
import { RequireAuth, GuestOnly, NotForCustomers } from './components/Guards.jsx';
import { PageLoader } from './components/ui.jsx';
import StepUpDialog from './components/StepUpDialog.jsx';
import Home from './pages/Home.jsx';
import Services from './pages/Services.jsx';
import NotFound from './pages/NotFound.jsx';
import { useAuth, useHideBusiness } from './lib/auth.jsx';
import { page, usePreload } from './lib/lazyPage.jsx';

// الصفحة الرئيسية والخدمات تُحمّل فورًا؛ باقي الصفحات تُحمّل عند فتحها (موقع أخف وأسرع في أول زيارة)
// ولو كودها وصل مسبقًا (التحميل المسبق تحت) تنعرض فورًا — lib/lazyPage.jsx
const load = {
  search: () => import('./pages/Search.jsx'),
  faq: () => import('./pages/Faq.jsx'),
  score: () => import('./pages/ScoreInfo.jsx'),
  business: () => import('./pages/Business.jsx'),
  now: () => import('./pages/Now.jsx'),
  service: () => import('./pages/ServiceLanding.jsx'),
  company: () => import('./pages/Company.jsx'),
  compare: () => import('./pages/Compare.jsx'),
  city: () => import('./pages/CityPage.jsx'),
  best: () => import('./pages/BestPage.jsx'),
  tips: () => import('./pages/Tips.jsx'),
  statics: () => import('./pages/Static.jsx'),
  trust: () => import('./pages/Trust.jsx'),
  auth: () => import('./pages/Auth.jsx'),
  account: () => import('./pages/account/AccountRoutes.jsx'),
  companyPanel: () => import('./pages/company/CompanyRoutes.jsx'),
  admin: () => import('./pages/admin/AdminRoutes.jsx'),
  market: () => import('./pages/market/MarketRoutes.jsx'),
  staff: () => import('./pages/staff/StaffRoutes.jsx'),
  print: () => import('./pages/QuotePrint.jsx'),
  invoice: () => import('./pages/InvoicePrint.jsx'),
  track: () => import('./pages/Track.jsx'),
  areaPrices: () => import('./pages/AreaPrices.jsx'),
  ask: () => import('./pages/Ask.jsx'),
  calc: () => import('./pages/PriceCalculator.jsx'),
  deals: () => import('./pages/Deals.jsx'),
  history: () => import('./pages/account/History.jsx'),
  wallet: () => import('./pages/account/Wallet.jsx'),
  campaign: () => import('./pages/CampaignPage.jsx'),
  help: () => import('./pages/Help.jsx'),
};

const SearchPage = page(load.search);
const FaqPage = page(load.faq);
const ScoreInfoPage = page(load.score);
const BusinessPage = page(load.business);
const NowPage = page(load.now);
const ServiceLanding = page(load.service);
const CompanyPage = page(load.company);
const ComparePage = page(load.compare);
const CityPage = page(load.city);
const CitiesIndex = page(load.city, 'CitiesIndex');
const BestPage = page(load.best);
const TipsPage = page(load.tips);
const TipArticle = page(load.tips, 'TipArticle');
const HowItWorks = page(load.statics, 'HowItWorks');
const About = page(load.statics, 'About');
const Contact = page(load.statics, 'Contact');
const Legal = page(load.statics, 'Legal');
const AccessibilityPage = page(load.trust, 'Accessibility');
const StatusPage = page(load.trust, 'ServiceStatus');
const Login = page(load.auth, 'Login');
const Register = page(load.auth, 'Register');
const ForgotPassword = page(load.auth, 'ForgotPassword');
const ResetPassword = page(load.auth, 'ResetPassword');
const VerifyEmail = page(load.auth, 'VerifyEmail');
const AccountRoutes = page(load.account);
const CompanyRoutes = page(load.companyPanel);
const AdminRoutes = page(load.admin);
const MarketRoutes = page(load.market);
const StaffRoutes = page(load.staff);
const QuotePrint = page(load.print);
const InvoicePrint = page(load.invoice);
const TrackPage = page(load.track);
const AreaPricesPage = page(load.areaPrices);
const AskPage = page(load.ask);
const QuestionPage = page(load.ask, 'QuestionPage');
const PriceCalculator = page(load.calc);
const DealsPage = page(load.deals);
const DealPage = page(load.deals, 'DealPage');
const PublicHistory = page(load.history, 'PublicHistory');
const GiftPage = page(load.wallet, 'GiftPage');
const CampaignPage = page(load.campaign);
const HelpPage = page(load.help);
const MiniSite = page(() => import('./pages/MiniSite.jsx'));

/*
  تحميل مسبق: أول ما تفتح الصفحة الأولى وتهدى، نجيب كود الصفحات الأساسية بهدوء في الخلفية (وحدة وحدة).
  بدونه: أول ضغطة على أي رابط كانت تنتظر تحميل كود الصفحة والصفحة القديمة واقفة قدامك = "تعليق".
*/
const PUBLIC_PAGES = [load.search, load.company, load.faq, load.business, load.service, load.statics, load.auth, load.market, load.score, load.city, load.tips, load.best, load.now, load.compare];
const DASHBOARD = { customer: load.account, company: load.companyPanel, admin: load.admin, staff: load.staff };
export default function App() {
  const { user } = useAuth();
  // الزائر والعميل ما تظهر لهم صفحات الشركات ولا الماركت — ما نحمّلها لهم مسبقًا (توفير بيانات ومعالج على الجوال)
  const hideBusiness = useHideBusiness();
  usePreload([DASHBOARD[user?.role], ...PUBLIC_PAGES.filter((p) => !hideBusiness || (p !== load.business && p !== load.market))], user?.role || 'guest');
  return (
    <>
      <ScrollToTop />
      <StepUpDialog />
      <ErrorBoundary>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/s/:slug" element={<MiniSite />} />
          <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
          <Route path="/register" element={<GuestOnly><Register /></GuestOnly>} />
          {/* الشركات والفنيين: روابط خاصة ما تظهر للزوار */}
          <Route path="/company-login" element={<GuestOnly><Login key="company" kind="company" /></GuestOnly>} />
          <Route path="/company-register" element={<GuestOnly><Register key="company" kind="company" /></GuestOnly>} />
          <Route path="/tech-login" element={<GuestOnly><Login key="technician" kind="technician" /></GuestOnly>} />
          <Route path="/tech-register" element={<GuestOnly><Register key="technician" kind="technician" /></GuestOnly>} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          {/* عرض السعر للطباعة / PDF (بدون رأس وتذييل الموقع) */}
          <Route path="/print/quote/:ref" element={<RequireAuth><QuotePrint /></RequireAuth>} />
          <Route path="/print/invoice/:ref" element={<RequireAuth><InvoicePrint /></RequireAuth>} />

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
            <Route path="fazaa-score" element={<ScoreInfoPage />} />
            <Route path="business" element={<NotForCustomers><BusinessPage /></NotForCustomers>} />
            <Route path="now" element={<NowPage />} />
            <Route path="price-calculator" element={<PriceCalculator />} />
            <Route path="history/:token" element={<PublicHistory />} />
            <Route path="gift" element={<GiftPage />} />
            <Route path="c/:slug" element={<CampaignPage />} />
            <Route path="help" element={<HelpPage />} />
            <Route path="deals" element={<DealsPage />} />
            <Route path="deals/:id" element={<DealPage />} />
            <Route path="ask" element={<AskPage />} />
            <Route path="ask/:id" element={<QuestionPage />} />
            <Route path="tips" element={<TipsPage />} />
            <Route path="tips/:slug" element={<TipArticle />} />
            <Route path="terms" element={<Legal kind="terms" />} />
            <Route path="privacy" element={<Legal kind="privacy" />} />
            <Route path="accessibility" element={<AccessibilityPage />} />
            <Route path="status" element={<StatusPage />} />
            <Route path="track/:token" element={<TrackPage />} />
            <Route path="prices/:service/:city/:area" element={<AreaPricesPage />} />
            <Route path="market/*" element={<NotForCustomers><MarketRoutes /></NotForCustomers>} />
            <Route path="account/*" element={<RequireAuth><AccountRoutes /></RequireAuth>} />
            <Route path="company/*" element={<RequireAuth roles={['company']}><CompanyRoutes /></RequireAuth>} />
            <Route path="admin/*" element={<RequireAuth roles={['admin']}><AdminRoutes /></RequireAuth>} />
            <Route path="team/*" element={<RequireAuth roles={['staff']}><StaffRoutes /></RequireAuth>} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </Suspense>
      </ErrorBoundary>
    </>
  );
}
