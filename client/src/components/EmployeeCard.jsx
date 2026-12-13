import { api } from '../api.js';
import { useAsync } from '../hooks.js';
import { date } from '../format.js';
import { Field } from './ui.jsx';
import { MailIcon, PhoneIcon, UserIcon } from './Icons.jsx';

/**
 * Right-sidebar card for an employee, loaded from /api/employees (dummy data for now).
 * `params` filters the directory and `choose` picks one of the matches.
 */
export default function EmployeeCard({ title, params, choose = (items) => items[0], emptyText }) {
  const key = JSON.stringify(params);
  const { data: emp, error, loading } = useAsync(async () => {
    const list = await api.employees(params);
    const hit = list.items.length ? choose(list.items) : null;
    return hit ? api.employee(hit.id) : null;
  }, [key]);

  return (
    <div className="panel side-card emp-card">
      <div className="emp-card-head">
        <span className="card-title">{title}</span>
        <span className="demo-pill" title="Employee details are dummy data for now">Demo</span>
      </div>

      {loading && !emp ? (
        <div className="emp-id">
          <span className="emp-avatar skeleton" />
          <div style={{ flex: 1 }}>
            <span className="skeleton" style={{ width: '60%', height: 14 }} />
            <span className="skeleton" style={{ width: '80%', height: 11, marginTop: 8 }} />
          </div>
        </div>
      ) : error ? (
        <div className="muted small">Couldn’t load employee: {error.message}</div>
      ) : !emp ? (
        <div className="emp-id">
          <span className="emp-avatar is-empty"><UserIcon /></span>
          <div className="muted small">{emptyText || 'No employee assigned.'}</div>
        </div>
      ) : (
        <>
          <div className="emp-id">
            <span className="emp-avatar mono">{emp.initials}</span>
            <div className="emp-name-wrap">
              <div className="emp-name">{emp.name}</div>
              <div className="muted small">{emp.title}</div>
              <div className="emp-tags">
                <span className="emp-tag mono">{emp.entityId}</span>
                <span className="emp-tag"><span className="emp-status-dot" />{emp.status}</span>
              </div>
            </div>
          </div>

          <div className="emp-actions">
            <a className="btn btn-ghost btn-sm" href={`mailto:${emp.email}`}><MailIcon width={14} height={14} /> Email</a>
            <a className="btn btn-ghost btn-sm" href={`tel:${emp.phone.replace(/\s/g, '')}`}><PhoneIcon width={14} height={14} /> Call</a>
          </div>

          <div className="fields">
            <Field label="Department">{emp.department}</Field>
            <Field label="Location">{emp.location}</Field>
            <Field label="Subsidiary">{emp.subsidiary}</Field>
            <Field label="Email"><a className="link" href={`mailto:${emp.email}`}>{emp.email}</a></Field>
            <Field label="Office" mono>{emp.phone}</Field>
            <Field label="Mobile" mono>{emp.mobile}</Field>
            <Field label="Reports To">{emp.supervisor}</Field>
            {emp.directReports?.length > 0 && <Field label="Team">{emp.directReports.length} direct report{emp.directReports.length === 1 ? '' : 's'}</Field>}
            <Field label="Joined" mono>{date(emp.hireDate)}</Field>
            <Field label="Tenure">{emp.tenure}</Field>
            <Field label="Hours">{emp.workHours}</Field>
          </div>
        </>
      )}
    </div>
  );
}
