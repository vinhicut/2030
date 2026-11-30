import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Database, MessageCircle, RefreshCw, ShieldCheck } from 'lucide-react';
import { adminRequest, formatBirthSummary, formatDateTimeVN, formatVND } from '../services/adminApi';

export default function AdminOverviewView({ currentUser }) {
  const navigate = useNavigate();
  const [stats, setStats] = useState(null);
  const [conversations, setConversations] = useState([]);
  const [recentCharts, setRecentCharts] = useState([]);
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const isLevel1 = Number(currentUser?.admin_level || 0) === 1 || currentUser?.role === 'developer';

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const requests = [
        adminRequest('/api/admin/stats'),
        adminRequest('/api/admin/chat/conversations'),
        adminRequest('/api/admin/charts?limit=6&offset=0'),
      ];
      if (isLevel1) {
        requests.push(adminRequest('/api/admin/system/health').catch(() => null));
      }
      const [statsRes, chatRes, chartsRes, healthRes] = await Promise.all(requests);
      setStats(statsRes?.data || {});
      setConversations(chatRes?.data || []);
      setRecentCharts(chartsRes?.data || []);
      if (healthRes?.data) setHealth(healthRes.data);
    } catch (err) {
      setError(err.message || 'Không tải được dữ liệu tổng quan.');
    } finally {
      setLoading(false);
    }
  }, [isLevel1]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const unreadThreads = conversations.filter((c) => Number(c.unread_count) > 0);

  return (
    <div className="adm-view">
      <header className="adm-page-head">
        <div>
          <h1>Tổng quan vận hành</h1>
          {unreadThreads.length > 0 && (
            <p>Hiện có {unreadThreads.length} hội thoại khách hàng đang chờ phản hồi.</p>
          )}
        </div>
        <div className="adm-head-actions">
          <button type="button" className="adm-btn" onClick={loadOverview} disabled={loading}>
            <RefreshCw size={14} /> Làm mới
          </button>
          <Link to="/quan-ly/hoi-thoai" className="adm-btn adm-btn-primary">
            <MessageCircle size={14} /> Mở hộp thư CSKH
          </Link>
        </div>
      </header>

      {error && <div className="adm-alert error" role="alert">{error}</div>}

      <section className="adm-kpi-strip" aria-label="Chỉ số cốt lõi">
        <div className="adm-kpi-cell">
          <div className="adm-kpi-label">Tin nhắn chờ trả lời</div>
          <div className="adm-kpi-value">{stats ? stats.unread_messages : '—'}</div>
          {stats?.unread_messages > 0 && (
            <div className="adm-kpi-sub is-alert">
              {unreadThreads.length} hội thoại có tin mới
            </div>
          )}
        </div>
        <div className="adm-kpi-cell">
          <div className="adm-kpi-label">Khách hàng &amp; Hồ sơ</div>
          <div className="adm-kpi-value">{stats ? stats.total_users : '—'}</div>
        </div>
        <div className="adm-kpi-cell">
          <div className="adm-kpi-label">Kho lá số &amp; Bài luận</div>
          <div className="adm-kpi-value">{stats ? `${stats.total_charts || 0}` : '—'}</div>
        </div>
        <div className="adm-kpi-cell">
          <div className="adm-kpi-label">Đơn thanh toán thành công</div>
          <div className="adm-kpi-value">{stats ? formatVND(stats.total_revenue) : '—'}</div>
          <div className="adm-kpi-sub is-positive">{stats ? `${stats.paid_orders || 0} đơn đã đối soát SePay` : 'Đang tải…'}</div>
        </div>
      </section>

      <div className="adm-grid-2 adm-grid-fill">
        <section className="adm-panel adm-panel-flex">
          <div className="adm-panel-head">
            <h2>Hội thoại</h2>
          </div>
          <div className="adm-panel-body adm-panel-scroll" style={{ padding: 0 }}>
            {conversations.length === 0 ? (
              <div className="adm-empty">Chưa có cuộc hội thoại nào từ khách hàng.</div>
            ) : (
              <table className="adm-table">
                <tbody>
                  {conversations.map((conv) => (
                    <tr
                      key={conv.customer_id}
                      className="adm-row-clickable"
                      onClick={() => navigate(`/quan-ly/hoi-thoai?customer=${conv.customer_id}`)}
                    >
                      <td>
                        <div style={{ fontWeight: 600 }}>{conv.display_name}</div>
                        <div style={{ fontSize: 12, color: '#71717a', maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {conv.last_message}
                        </div>
                      </td>
                      <td className="num" style={{ whiteSpace: 'nowrap' }}>
                        {Number(conv.unread_count) > 0 ? (
                          <span className="adm-badge adm-badge-accent">{conv.unread_count} mới</span>
                        ) : (
                          <span style={{ fontSize: 12, color: '#71717a' }}>{formatDateTimeVN(conv.last_message_at)}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>

        <section className="adm-panel adm-panel-flex">
          <div className="adm-panel-head">
            <h2>Lá số lập gần đây</h2>
            <Link to="/quan-ly/la-so" className="adm-btn adm-btn-sm">
              Kho lá số <ArrowRight size={13} />
            </Link>
          </div>
          <div className="adm-panel-body adm-panel-scroll" style={{ padding: 0 }}>
            {recentCharts.length === 0 ? (
              <div className="adm-empty">Chưa có lá số nào được lưu.</div>
            ) : (
              <table className="adm-table">
                <tbody>
                  {recentCharts.map((ch) => (
                    <tr
                      key={ch.id}
                      className="adm-row-clickable"
                      onClick={() => navigate(`/quan-ly/la-so?id=${ch.id}`)}
                    >
                      <td style={{ width: '58%' }}>
                        <div style={{ fontWeight: 600, color: 'var(--adm-ink)', marginBottom: 3 }}>{ch.ho_ten}</div>
                        <div className="adm-tabular" style={{ fontSize: 12, color: '#71717a' }}>
                          {formatBirthSummary(ch)}
                        </div>
                      </td>
                      <td className="num" style={{ width: '42%', whiteSpace: 'nowrap' }}>
                        <div style={{ marginBottom: 3 }}>
                          <code className="adm-code">{ch.chart_code}</code>
                        </div>
                        <div className="adm-tabular" style={{ fontSize: 12, color: '#71717a' }}>
                          {formatDateTimeVN(ch.updated_at)}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>

      <div className="adm-grid-2 adm-grid-bottom">
        <section className="adm-panel">
          <div className="adm-panel-head">
            <h2>Nội dung chuyên mục</h2>
            <div style={{ display: 'flex', gap: 6 }}>
              <Link to="/quan-ly/ky-mon" className="adm-btn adm-btn-sm">Kỳ Môn</Link>
              <Link to="/quan-ly/phat-phap" className="adm-btn adm-btn-sm">Phật Pháp</Link>
            </div>
          </div>
          <div className="adm-panel-body">
            <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: 10, borderBottom: '1px solid var(--adm-border)', marginBottom: 10 }}>
              <span>Chuyên mục Kỳ Môn Độn Giáp</span>
              <strong className="adm-tabular">{stats?.total_qimen ?? '—'} bài viết</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Chuyên mục Phật Pháp</span>
              <strong className="adm-tabular">{stats?.total_buddhism ?? '—'} bài viết</strong>
            </div>
          </div>
        </section>

        {isLevel1 && (
          <section className="adm-panel">
            <div className="adm-panel-head">
              <h2 style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <Database size={15} /> Hệ thống &amp; Sao lưu
              </h2>
              <Link to="/quan-ly/phan-quyen" className="adm-btn adm-btn-sm">
                Chi tiết <ArrowRight size={13} />
              </Link>
            </div>
            <div className="adm-panel-body">
              {!health ? (
                <div style={{ color: '#71717a', fontSize: 13 }}>Đang kiểm tra…</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Cơ sở dữ liệu</span>
                    <span className={`adm-badge ${health.healthy ? 'adm-badge-positive' : 'adm-badge-accent'}`}>
                      <ShieldCheck size={12} /> {health.healthy ? '10/10 ổn định' : 'Cần kiểm tra'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Dung lượng</span>
                    <strong className="adm-tabular">{health.total_db_mb} MB</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Sao lưu gần nhất</span>
                    <span className="adm-tabular" style={{ color: '#52525b' }}>
                      {health.latest_backup ? `${health.latest_backup.filename} (${health.latest_backup.size_kb} KB)` : 'Chưa có'}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
