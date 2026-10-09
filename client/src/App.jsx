import { lazy, Suspense } from 'react';
import { Routes, Route } from 'react-router-dom';
import Layout, { ScrollToTop } from './components/Layout.jsx';
import { RequireAuth, GuestOnly } from './components/Guards.jsx';
import { PageLoader } from './components/ui.jsx';
import Home from './pages/Home.jsx';
import Services from './pages/Services.jsx';
import SearchPage from './pages/Search.jsx';
import CompanyPage from './pages/Company.jsx';
import NotFound from './pages/NotFound.jsx';
import { HowItWorks, About, Contact, Legal } from './pages/Static.jsx';
import { Login, Register, ForgotPassword, ResetPassword, VerifyEmail } from './pages/Auth.jsx';

// لوحات التحكم تُحمّل عند الحاجة فقط لتسريع الموقع
const AccountRoutes = lazy(() => import('./pages/account/AccountRoutes.jsx'));
const CompanyRoutes = lazy(() => import('./pages/company/CompanyRoutes.jsx'));
const AdminRoutes = lazy(() => import('./pages/admin/AdminRoutes.jsx'));
const MarketRoutes = lazy(() => import('./pages/market/MarketRoutes.jsx'));

export default function App() {
  return (
    <>
      <ScrollToTop />
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
          <Route path="/register" element={<GuestOnly><Register /></GuestOnly>} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/verify-email" element={<VerifyEmail />} />

          <Route element={<Layout />}>
            <Route index element={<Home />} />
            <Route path="services" element={<Services />} />
            <Route path="search" element={<SearchPage />} />
            <Route path="companies/:slug" element={<CompanyPage />} />
            <Route path="how-it-works" element={<HowItWorks />} />
            <Route path="about" element={<About />} />
            <Route path="contact" element={<Contact />} />
            <Route path="terms" element={<Legal kind="terms" />} />
            <Route path="privacy" element={<Legal kind="privacy" />} />
            <Route path="market/*" element={<MarketRoutes />} />
            <Route path="account/*" element={<RequireAuth><AccountRoutes /></RequireAuth>} />
            <Route path="company/*" element={<RequireAuth roles={['company']}><CompanyRoutes /></RequireAuth>} />
            <Route path="admin/*" element={<RequireAuth roles={['admin']}><AdminRoutes /></RequireAuth>} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </Suspense>
    </>
  );
}
