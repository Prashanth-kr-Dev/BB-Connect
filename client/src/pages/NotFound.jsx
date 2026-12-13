import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <div className="page">
      <div className="state">
        <div className="big-404 mono">404</div>
        <div className="state-title">Page not found</div>
        <Link className="btn btn-primary" to="/sales-orders">Go to Sales Orders</Link>
      </div>
    </div>
  );
}
