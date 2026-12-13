import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import SalesOrders from './pages/SalesOrders.jsx';
import SalesOrderView from './pages/SalesOrderView.jsx';
import Fulfillments from './pages/Fulfillments.jsx';
import FulfillmentView from './pages/FulfillmentView.jsx';
import NotFound from './pages/NotFound.jsx';
import About from './pages/About.jsx';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Navigate to="/sales-orders" replace />} />
        <Route path="sales-orders" element={<SalesOrders />} />
        <Route path="sales-orders/:id" element={<SalesOrderView />} />
        <Route path="item-fulfillments" element={<Fulfillments />} />
        <Route path="item-fulfillments/:id" element={<FulfillmentView />} />
        <Route path="about" element={<About />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
