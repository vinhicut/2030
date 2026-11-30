import React, { useCallback, useEffect, useState } from 'react';
import { Database, RefreshCw, ShieldCheck } from 'lucide-react';
import { adminRequest, formatDateTimeVN } from '../services/adminApi';

const ACTION_META = {
  'user.create': { label: 'Tạo tài khoản', tone: 'positive' },
  'user.update': { label: 'Phân quyền', tone: 'warning' },
  'user.delete': { label: 'Xóa tài khoản', tone: 'accent' },
  'customer.classify': { label: 'Cập nhật hồ sơ', tone: 'neutral' },
  'reading.create': { label: 'Tạo bài luận', tone: 'positive' },
  'reading.update': { label: 'Sửa bài luận', tone: 'warning' },
  'reading.delete': { label: 'Xóa bài luận', tone: 'accent' },
  'qimen.create': { label: 'Đăng Kỳ Môn', tone: 'positive' },
  'qimen.update': { label: 'Sửa Kỳ Môn', tone: 'warning' },
  'qimen.delete': { label: 'Xóa Kỳ Môn', tone: 'accent' },
  'buddhism.create': { label: 'Đăng Phật Pháp', tone: 'positive' },
  'buddhism.update': { label: 'Sửa Phật Pháp', tone: 'warning' },
  'buddhism.delete': { label: 'Xóa Phật Pháp', tone: 'accent' },
  'article.create': { label: 'Đăng bài viết', tone: 'positive' },
  'article.update': { label: 'Sửa bài viết', tone: 'warning' },
  'article.delete': { label: 'Xóa bài viết', tone: 'accent' },
};

const TARGET_LABELS = {
  user: 'Tài khoản',
  chart_reading: 'Bài luận giải',
  reading: 'Bài luận giải',
  chart: 'Lá số',
  user_chart: 'Lá số',
  qimen_article: 'Kỳ Môn',
  buddhism_article: 'Phật Pháp',
  article: 'Bài viết',
};

function formatAuditAction(action) {
  const key = String(action || '').trim().toLowerCase();
  return ACTION_META[key] || { label: action || 'Thao tác', tone: 'neutral' };
}

function formatAuditTarget(type, id) {
  const key = String(type || '').trim().toLowerCase();
  const label = TARGET_LABELS[key] || type || 'Hệ thống';
  return id ? `${label} #${id}` : label;
}

export default function SystemGovernanceView() {
  const [tab, setTab] = useState('health'); // 'health' | 'audit' | 'roles'
  const [health, setHealth] = useState(null);
  const [logs, setLogs] = useState([]);
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [hRes, aRes, uRes] = await Promise.all([
        adminRequest('/api/admin/system/health'),
        adminRequest('/api/admin/audit-logs?limit=60'),
        adminRequest('/api/admin/users?limit=100&offset=0'),
      ]);
      setHealth(hRes.data || null);
      setLogs(aRes.data || []);
      setStaff(uRes.data || []);
    } catch (err) {
      setError(err.message || 'Không tải được dữ liệu kiểm toán hệ thống.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const updateRole = async (user, changes) => {
    setError('');
    setNotice('');
    try {
      await adminRequest(`/api/admin/users/${user.id}`, { method: 'PUT', body: changes });
      setNotice(`Đã cập nhật quyền cho ${user.email}.`);
      loadAll();
    } catch (err) {
      setError(err.message || 'Không thể cập nhật phân quyền.');
    }
  };

  return (
    <div className="adm-view">
      <header className="adm-page-head">
        <div>
          <h1>Phân quyền &amp; Kiểm toán</h1>
        </div>
        <div className="adm-head-actions">
          <button type="button" className="adm-btn" onClick={loadAll} disabled={loading}>
            <RefreshCw size={14} /> Làm mới
          </button>
        </div>
      </header>

      {error && <div className="adm-alert error" role="alert">{error}</div>}
      {notice && <div className="adm-alert success" role="status">{notice}</div>}

      <div className="adm-tabs">
        <button type="button" className={`adm-tab ${tab === 'health' ? 'active' : ''}`} onClick={() => setTab('health')}>
          <Database size={14} />
          <span>Hệ thống &amp; Sao lưu</span>
        </button>
        <button type="button" className={`adm-tab ${tab === 'audit' ? 'active' : ''}`} onClick={() => setTab('audit')}>
          <ShieldCheck size={14} />
          <span>Nhật ký</span>
        </button>
        <button type="button" className={`adm-tab ${tab === 'roles' ? 'active' : ''}`} onClick={() => setTab('roles')}>
          <span>Phân quyền</span>
        </button>
      </div>

      {tab === 'health' && health && (
        <div className="adm-view" style={{ gap: 14 }}>
          <div className="adm-kpi-strip" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
            <div className="adm-kpi-cell">
              <div className="adm-kpi-label">Cơ sở dữ liệu</div>
              <div className="adm-kpi-value">{health.healthy ? '10/10 ổn định' : 'Cần kiểm tra'}</div>
            </div>
            <div className="adm-kpi-cell">
              <div className="adm-kpi-label">Dung lượng dữ liệu</div>
              <div className="adm-kpi-value">{health.total_db_mb} MB</div>
            </div>
            <div className="adm-kpi-cell">
              <div className="adm-kpi-label">Sao lưu gần nhất</div>
              <div className="adm-kpi-value" style={{ fontSize: 18 }}>
                {health.latest_backup ? `${health.latest_backup.size_kb} KB` : 'Chưa có'}
              </div>
              {health.latest_backup && (
                <div className="adm-kpi-sub">{formatDateTimeVN(health.latest_backup.created_at)}</div>
              )}
            </div>
          </div>

          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead>
                <tr>
                  <th>Phân hệ</th>
                  <th>Tệp</th>
                  <th className="num">Dung lượng</th>
                  <th className="num">Bộ đệm</th>
                  <th className="num">Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {(health.databases || []).map((db) => (
                  <tr key={db.key}>
                    <td><strong>{db.label}</strong></td>
                    <td><code className="adm-code">{db.filename}</code></td>
                    <td className="num">{db.size_kb} KB</td>
                    <td className="num">{db.wal_kb} KB</td>
                    <td className="num">
                      <span className={`adm-badge ${db.integrity === 'ok' ? 'adm-badge-positive' : 'adm-badge-accent'}`}>
                        {db.integrity === 'ok' ? 'Ổn định' : db.integrity}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th>Thời gian</th>
                <th>Người thực hiện</th>
                <th className="center">Thao tác</th>
                <th>Đối tượng</th>
                <th>Chi tiết</th>
              </tr>
            </thead>
            <tbody>
              {logs.length === 0 ? (
                <tr><td colSpan={5} className="adm-empty">Chưa có nhật ký.</td></tr>
              ) : (
                logs.map((l) => {
                  const act = formatAuditAction(l.action);
                  return (
                    <tr key={l.id}>
                      <td className="adm-tabular" style={{ fontSize: 12.5, color: '#71717a', whiteSpace: 'nowrap' }}>
                        {formatDateTimeVN(l.created_at)}
                      </td>
                      <td>
                        <div style={{ fontWeight: 600, fontSize: 13 }}>{l.actor_name || l.actor_email || 'Hệ thống'}</div>
                        {l.actor_email && l.actor_name && (
                          <div style={{ fontSize: 11.5, color: '#71717a' }}>{l.actor_email}</div>
                        )}
                      </td>
                      <td className="center">
                        <span className={`adm-badge adm-badge-${act.tone}`}>{act.label}</span>
                      </td>
                      <td style={{ fontSize: 13, whiteSpace: 'nowrap', color: '#3f3f46' }}>
                        {formatAuditTarget(l.target_type, l.target_id)}
                      </td>
                      <td style={{ fontSize: 13, color: '#18181b' }}>{l.summary}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'roles' && (
        <div className="adm-table-wrap">
          <table className="adm-table">
            <thead>
              <tr>
                <th>Tài khoản</th>
                <th className="center">Vai trò</th>
                <th className="center">Cấp quản trị</th>
              </tr>
            </thead>
            <tbody>
              {staff.map((u) => {
                const emailLower = String(u.email || '').trim().toLowerCase();
                const effectiveType =
                  u.account_type === 'developer' || u.role === 'developer' || emailLower === 'tranngocxuanbach7@gmail.com'
                    ? 'developer'
                    : (u.account_type || 'user');
                return (
                  <tr key={u.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{u.name || u.email}</div>
                      <div style={{ fontSize: 12, color: '#71717a' }}>{u.email}</div>
                    </td>
                    <td className="center">
                      <div style={{ display: 'flex', justifyContent: 'center' }}>
                        <select
                          className="adm-select"
                          style={{ width: 168, textAlign: 'center', textAlignLast: 'center' }}
                          value={effectiveType}
                          onChange={(e) => updateRole(u, { account_type: e.target.value })}
                        >
                          <option value="user">Khách hàng</option>
                          <option value="collaborator">Cộng tác viên</option>
                          <option value="admin">Quản trị viên</option>
                          <option value="developer">Nhà phát triển</option>
                        </select>
                      </div>
                    </td>
                    <td className="center">
                      {effectiveType === 'developer' ? (
                        <span className="adm-badge adm-badge-positive">Toàn quyền</span>
                      ) : effectiveType === 'admin' ? (
                        <div style={{ display: 'flex', justifyContent: 'center' }}>
                          <select
                            className="adm-select"
                            style={{ width: 110, textAlign: 'center', textAlignLast: 'center' }}
                            value={u.admin_level || 2}
                            onChange={(e) => updateRole(u, { account_type: 'admin', admin_level: Number(e.target.value) })}
                          >
                            <option value={1}>Cấp 1</option>
                            <option value={2}>Cấp 2</option>
                            <option value={3}>Cấp 3</option>
                          </select>
                        </div>
                      ) : (
                        <span style={{ color: '#71717a' }}>—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
