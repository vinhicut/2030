import React, { useCallback, useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { adminRequest, formatDateTimeVN } from '../services/adminApi';

const HIDDEN_ROLES = new Set(['admin', 'manager', 'developer', 'collaborator']);

function isPureCustomer(u) {
  const accountType = String(u?.account_type || 'user').toLowerCase();
  const role = String(u?.role || 'user').toLowerCase();
  const adminLevel = Number(u?.admin_level || 0);
  if (accountType !== 'user') return false;
  if (HIDDEN_ROLES.has(role)) return false;
  if (adminLevel > 0) return false;
  return true;
}

export default function CustomerDirectoryView() {
  const [users, setUsers] = useState([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({
        limit: '200',
        offset: '0',
        only_customers: '1',
      });
      if (search.trim()) qs.set('search', search.trim());
      const res = await adminRequest(`/api/admin/users?${qs.toString()}`);
      const filtered = (res.data || []).filter(isPureCustomer);
      setUsers(filtered);
      setTotal(Number(res.total ?? filtered.length));
    } catch (err) {
      setError(err.message || 'Không tải được danh sách khách hàng.');
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadUsers();
    }, 220);
    return () => window.clearTimeout(timer);
  }, [loadUsers]);

  return (
    <div className="adm-view">
      <header className="adm-page-head">
        <div>
          <h1>Hồ sơ khách hàng</h1>
        </div>
      </header>

      {error && <div className="adm-alert error" role="alert">{error}</div>}

      <div className="adm-toolbar">
        <div className="adm-search-box">
          <Search size={15} color="#71717a" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm tên, email…"
          />
        </div>
        <span className="adm-tabular" style={{ fontSize: 12.5, color: '#71717a' }}>
          Tổng: {total} khách hàng
        </span>
      </div>

      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead>
            <tr>
              <th>Khách hàng</th>
              <th className="center">Mã giới thiệu</th>
              <th className="center">Lá số</th>
              <th className="center">Bài luận</th>
              <th className="center">Số dư AI</th>
              <th>Đăng nhập gần nhất</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={6} className="adm-empty">Đang tải dữ liệu khách hàng…</td></tr>
            ) : users.length === 0 ? (
              <tr><td colSpan={6} className="adm-empty">Không tìm thấy hồ sơ khách hàng phù hợp.</td></tr>
            ) : (
              users.map((u) => (
                <tr key={u.id}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div className="adm-avatar">
                        {u.avatar ? <img src={u.avatar} alt="" /> : (u.name || u.email || '?').slice(0, 1).toUpperCase()}
                      </div>
                      <div>
                        <div style={{ fontWeight: 600 }}>
                          {u.name || 'Chưa đặt tên'}{' '}
                          {u.is_online ? <span className="adm-badge adm-badge-positive" style={{ marginLeft: 4 }}>Online</span> : null}
                        </div>
                        <div style={{ fontSize: 12, color: '#71717a' }}>{u.email}{u.phone ? ` · ${u.phone}` : ''}</div>
                      </div>
                    </div>
                  </td>
                  <td className="center">
                    {u.referral_code ? (
                      <code className="adm-code">{u.referral_code}</code>
                    ) : (
                      <span style={{ color: '#a1a1aa' }}>—</span>
                    )}
                  </td>
                  <td className="center">{u.total_charts || 0}</td>
                  <td className="center">{u.total_readings || 0}</td>
                  <td className="center">{u.ai_credits || 0}</td>
                  <td className="adm-tabular" style={{ fontSize: 12.5, color: '#71717a' }}>
                    {formatDateTimeVN(u.last_login_at)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
