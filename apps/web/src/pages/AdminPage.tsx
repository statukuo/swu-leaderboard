import { Fragment, useCallback, useEffect, useState, type FormEvent } from 'react';
import { ROLES, USER_STATUSES, type PublicUser, type Role, type UserListFilter, type UserStatus } from '@swu/shared';
import { api, errorMessage } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { AdminNav } from '../components/AdminNav';
import './AdminPage.less';

type Filter = UserListFilter | 'all';
const FILTERS: Filter[] = ['pending', 'approved', 'rejected', 'deactivated', 'all'];

function EditUserRow({
  user,
  isSelf,
  onSaved,
  onCancel,
}: {
  user: PublicUser;
  isSelf: boolean;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [displayName, setDisplayName] = useState(user.displayName);
  const [role, setRole] = useState<Role>(user.role);
  const [status, setStatus] = useState<UserStatus>(user.status);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.updateUser(user.id, isSelf ? { displayName } : { displayName, role, status });
      onSaved();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <tr className="admin__edit">
      <td colSpan={5}>
        <form className="form" onSubmit={handleSubmit} aria-label={`Edit ${user.email}`}>
          <label>
            Display name
            <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} required minLength={2} />
          </label>
          <label>
            Role
            <select value={role} onChange={(e) => setRole(e.target.value as Role)} disabled={isSelf}>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
          <label>
            Status
            <select value={status} onChange={(e) => setStatus(e.target.value as UserStatus)} disabled={isSelf}>
              {USER_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="btn btn--primary btn--small">
            Save
          </button>
          <button type="button" className="btn btn--small" onClick={onCancel}>
            Cancel
          </button>
          {error && (
            <p className="alert alert--error" role="alert">
              {error}
            </p>
          )}
        </form>
      </td>
    </tr>
  );
}

export function AdminPage() {
  const { user: me } = useAuth();
  const [filter, setFilter] = useState<Filter>('pending');
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listUsers(filter === 'all' ? undefined : filter);
      setUsers(res.users);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(action: () => Promise<unknown>) {
    setError(null);
    setNotice(null);
    try {
      await action();
      setEditingId(null);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  function handleDeactivate(user: PublicUser) {
    const message =
      `Deactivate ${user.displayName}? They can no longer log in. Their matches and ratings are kept, and their ` +
      `email and display name are renamed with a legacy_ prefix so a new account can use them. This cannot be undone.`;
    if (!window.confirm(message)) return;
    void run(() => api.deactivateUser(user.id));
  }

  return (
    <section className="admin">
      <h1>Admin panel</h1>
      <AdminNav />
      <div className="admin__filters" role="group" aria-label="Filter by status">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            className={`btn btn--small${f === filter ? ' admin__filter--active' : ''}`}
            aria-pressed={f === filter}
            onClick={() => setFilter(f)}
          >
            {f}
          </button>
        ))}
      </div>

      {error && (
        <p className="alert alert--error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="alert alert--success" role="status">
          {notice}
        </p>
      )}

      {loading ? (
        <p>Loading…</p>
      ) : users.length === 0 ? (
        <p>No users.</p>
      ) : (
        <div className="admin__table-wrap">
          <table className="admin__table">
            <thead>
              <tr>
                <th>Display name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const isSelf = u.id === me?.id;
                return (
                  <Fragment key={u.id}>
                  <tr data-testid={`user-row-${u.email}`}>
                    <td>{u.displayName}</td>
                    <td>{u.email}</td>
                    <td>{u.role}</td>
                    <td>
                      {u.deactivatedAt ? (
                        <span className="status-badge status-badge--deactivated">deactivated</span>
                      ) : (
                        <span className={`status-badge status-badge--${u.status}`}>{u.status}</span>
                      )}
                      {!u.emailVerified && <span className="status-badge status-badge--unverified">email not confirmed</span>}
                    </td>
                    <td>
                      {u.deactivatedAt ? (
                        <span className="muted">
                          Deactivated {new Date(u.deactivatedAt).toLocaleDateString()}
                        </span>
                      ) : (
                        <div className="admin__actions">
                          {u.status !== 'approved' && (
                            <button
                              type="button"
                              className="btn btn--primary btn--small"
                              disabled={!u.emailVerified}
                              title={u.emailVerified ? undefined : 'Waiting for the user to confirm their email'}
                              onClick={() => run(() => api.approveUser(u.id))}
                            >
                              Approve
                            </button>
                          )}
                          {u.status === 'pending' && (
                            <button
                              type="button"
                              className="btn btn--danger btn--small"
                              onClick={() => run(() => api.rejectUser(u.id))}
                            >
                              Reject
                            </button>
                          )}
                          {u.status === 'pending' && !u.emailVerified && (
                            <>
                              <button
                                type="button"
                                className="btn btn--small"
                                title="Send a new confirmation link to this email"
                                onClick={() =>
                                  run(async () => {
                                    await api.adminResendVerification(u.id);
                                    setNotice(`A new confirmation link was sent to ${u.email}.`);
                                  })
                                }
                              >
                                Resend email
                              </button>
                              <button
                                type="button"
                                className="btn btn--small"
                                title="Confirm this email without the link, e.g. when the email never arrives"
                                onClick={() => {
                                  if (window.confirm(`Mark ${u.email} as confirmed without the link?`)) {
                                    void run(() => api.adminConfirmEmail(u.id));
                                  }
                                }}
                              >
                                Mark confirmed
                              </button>
                            </>
                          )}
                          <button type="button" className="btn btn--small" onClick={() => setEditingId(u.id)}>
                            Edit
                          </button>
                          {!isSelf && (
                            <button
                              type="button"
                              className="btn btn--danger btn--small"
                              onClick={() => handleDeactivate(u)}
                            >
                              Deactivate
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                  {editingId === u.id && (
                    <EditUserRow
                      user={u}
                      isSelf={isSelf}
                      onSaved={() => {
                        setEditingId(null);
                        void load();
                      }}
                      onCancel={() => setEditingId(null)}
                    />
                  )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
