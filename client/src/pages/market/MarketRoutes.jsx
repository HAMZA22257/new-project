import { Routes, Route } from 'react-router-dom';
import { RequireAuth } from '../../components/Guards.jsx';
import { MarketShell } from '../../components/market/MarketUI.jsx';
import { MarketHome, MarketSearch, MarketCategories } from './MarketBrowse.jsx';
import ListingPage from './ListingPage.jsx';
import { MarketOrders, OrderPage, DisputePage } from './MarketOrders.jsx';
import { MarketMessages, MarketSaved } from './MarketMessages.jsx';
import SellerRoutes from './SellerRoutes.jsx';
import { WantedList, WantedPage } from './MarketWanted.jsx';
import NotFound from '../NotFound.jsx';

// فزعة ماركت — التصفح للجميع، والطلبات والرسائل والمحفوظات تتطلب تسجيل الدخول (والحماية الحقيقية في الخادم)
export default function MarketRoutes() {
  return (
    <Routes>
      <Route element={<MarketShell />}>
        <Route index element={<MarketHome />} />
        <Route path="search" element={<MarketSearch />} />
        <Route path="categories" element={<MarketCategories />} />
        <Route path="wanted" element={<WantedList />} />
        <Route path="wanted/:id" element={<WantedPage />} />
        <Route path="l/:id" element={<ListingPage />} />
        <Route path="orders" element={<RequireAuth><MarketOrders /></RequireAuth>} />
        <Route path="orders/:ref" element={<RequireAuth><OrderPage /></RequireAuth>} />
        <Route path="disputes/:ref" element={<RequireAuth><DisputePage /></RequireAuth>} />
        <Route path="messages" element={<RequireAuth><MarketMessages /></RequireAuth>} />
        <Route path="messages/:id" element={<RequireAuth><MarketMessages /></RequireAuth>} />
        <Route path="saved" element={<RequireAuth><MarketSaved /></RequireAuth>} />
        <Route path="seller/*" element={<RequireAuth roles={['company']}><SellerRoutes /></RequireAuth>} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
