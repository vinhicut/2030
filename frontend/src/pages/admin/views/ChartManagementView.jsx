import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowUpDown, Eye, RefreshCw, Search, X } from 'lucide-react';
import { adminRequest, formatDateTimeVN } from '../services/adminApi';
import AdminChartCard from '../components/AdminChartCard';

function getBirthParts(ch = {}) {
  const day = ch.ngay_sinh !== undefined && ch.ngay_sinh !== null ? String(ch.ngay_sinh).padStart(2, '0') : '--';
  const month = ch.thang_sinh !== undefined && ch.thang_sinh !== null ? String(ch.thang_sinh).padStart(2, '0') : '--';
  const year = ch.nam_sinh || '----';
  const hour = String(ch.gio_sinh ?? 0).padStart(2, '0');
  const minute = String(ch.phut_sinh ?? 0).padStart(2, '0');
  const gender = ch.gioi_tinh || '—';
  const cal = ch.loai_lich === 'am_lich' ? 'Âm lịch' : 'Dương lịch';
  const limitYear = ch.nam_xem_han ? `Hạn ${ch.nam_xem_han}` : '—';
  return {
    date: `${day}/${month}/${year}`,
    time: `${hour}:${minute}`,
    gender,
    cal,
    limitYear,
  };
}

export default function ChartManagementView() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState('newest');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Thẻ lá số đang xem trực tiếp trên màn hình
  const [activeChart, setActiveChart] = useState(null);
  const handledQueryIdRef = useRef(null);

  const pageSize = 30;

  const loadList = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({
        limit: String(pageSize),
        offset: String(page * pageSize),
        sort: sortBy,
      });
      if (search.trim()) qs.set('search', search.trim());
      const res = await adminRequest(`/api/admin/charts?${qs.toString()}`);
      setItems(res.data || []);
      setTotal(Number(res.total || (res.data || []).length));
    } catch (err) {
      setError(err.message || 'Không tải được danh sách lá số.');
    } finally {
      setLoading(false);
    }
  }, [page, search, sortBy]);

  useEffect(() => {
    const t = window.setTimeout(() => loadList(), 220);
    return () => window.clearTimeout(t);
  }, [loadList]);

  const openChartCard = useCallback((chartRow) => {
    handledQueryIdRef.current = String(chartRow.id);
    setActiveChart(chartRow);
    setSearchParams({ id: String(chartRow.id) }, { replace: true });
  }, [setSearchParams]);

  const closeChartCard = useCallback(() => {
    handledQueryIdRef.current = searchParams.get('id') || '__closed__';
    setActiveChart(null);
    if (searchParams.has('id')) {
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // Nếu điều hướng từ Tổng quan hoặc CSKH kèm ?id=...
  useEffect(() => {
    const qid = searchParams.get('id');
    if (!qid || !Number(qid)) {
      handledQueryIdRef.current = null;
      return;
    }
    if (handledQueryIdRef.current === qid) return;
    const found = items.find((c) => Number(c.id) === Number(qid));
    if (found) {
      handledQueryIdRef.current = qid;
      setActiveChart(found);
      return;
    }
    handledQueryIdRef.current = qid;
    adminRequest(`/api/admin/charts/${qid}`)
      .then((res) => {
        if (res?.data && handledQueryIdRef.current === qid) {
          setActiveChart(res.data);
        }
      })
      .catch(() => {});
  }, [searchParams, items]);

  // Đóng thẻ lá số bằng phím Escape
  useEffect(() => {
    if (!activeChart) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') closeChartCard();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeChart, closeChartCard]);

  return (
    <div className="adm-view">
      <header className="adm-page-head">
        <div>
          <h1>Kho lá số</h1>
        </div>
        <div className="adm-head-actions">
          <button type="button" className="adm-btn" onClick={loadList} disabled={loading}>
            <RefreshCw size={14} /> Làm mới
          </button>
        </div>
      </header>

      {error && <div className="adm-alert error" role="alert">{error}</div>}

      <div className="adm-toolbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div className="adm-search-box">
            <Search size={15} color="#71717a" />
            <input
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(0); }}
              placeholder="Tìm mã lá số, họ tên…"
            />
          </div>
          <div className="adm-sort-box">
            <ArrowUpDown size={14} color="#71717a" />
            <select
              className="adm-sort-select"
              value={sortBy}
              onChange={(e) => { setSortBy(e.target.value); setPage(0); }}
              aria-label="Sắp xếp danh sách lá số"
            >
              <option value="newest">Thời gian: Mới nhất</option>
              <option value="oldest">Thời gian: Cũ nhất</option>
              <option value="name_asc">Tên đương số: A → Z</option>
              <option value="name_desc">Tên đương số: Z → A</option>
            </select>
          </div>
        </div>
        <span className="adm-tabular" style={{ fontSize: 12.5, color: '#71717a' }}>Tổng: {total} lá số</span>
      </div>

      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead>
            <tr>
              <th>Mã lá số</th>
              <th>Đương số &amp; Ngày giờ sinh</th>
              <th>Tài khoản khách hàng</th>
              <th className="center">Luận giải AI</th>
              <th>Thời điểm cập nhật</th>
              <th className="num">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={6} className="adm-empty">Đang tải danh sách lá số…</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan={6} className="adm-empty">Chưa có bản ghi lá số phù hợp.</td></tr>
            ) : (
              items.map((ch) => {
                const bp = getBirthParts(ch);
                return (
                  <tr key={ch.id} className="adm-row-clickable" onClick={() => openChartCard(ch)}>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <code className="adm-code">{ch.chart_code}</code>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600, marginBottom: 4 }}>{ch.ho_ten}</div>
                      <div className="adm-birth-grid adm-tabular">
                        <span>{bp.date}</span>
                        <span>{bp.time}</span>
                        <span>{bp.gender}</span>
                        <span>{bp.cal}</span>
                        <span>{bp.limitYear}</span>
                      </div>
                    </td>
                    <td>
                      <div style={{ fontSize: 13 }}>{ch.user_name || '—'}</div>
                      <div style={{ fontSize: 12, color: '#71717a' }}>{ch.user_email}</div>
                    </td>
                    <td className="center">
                      {ch.has_ai_reading ? (
                        <span className="adm-badge adm-badge-positive">Có</span>
                      ) : (
                        <span className="adm-badge adm-badge-neutral">Không</span>
                      )}
                    </td>
                    <td className="adm-tabular" style={{ fontSize: 12.5, color: '#71717a', whiteSpace: 'nowrap' }}>
                      {formatDateTimeVN(ch.updated_at)}
                    </td>
                    <td className="num" onClick={(e) => e.stopPropagation()}>
                      <button type="button" className="adm-btn adm-btn-sm" onClick={() => openChartCard(ch)}>
                        <Eye size={13} /> Xem
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="adm-pagination">
        <span className="adm-tabular">Trang {page + 1} · Hiển thị {items.length} / {total}</span>
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" className="adm-btn adm-btn-sm" disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>
            Trang trước
          </button>
          <button type="button" className="adm-btn adm-btn-sm" disabled={(page + 1) * pageSize >= total} onClick={() => setPage((p) => p + 1)}>
            Trang sau
          </button>
        </div>
      </div>

      {/* Thẻ hiển thị lá số lập lại trực tiếp kèm hệ thống nút lưu bên dưới */}
      {activeChart && (
        <div className="adm-chart-modal-backdrop" onClick={closeChartCard}>
          <div className="adm-chart-modal" onClick={(e) => e.stopPropagation()}>
            <div className="adm-chart-modal-head">
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <strong>{activeChart.ho_ten}</strong>
                  <code className="adm-code">{activeChart.chart_code}</code>
                </div>
                <div style={{ fontSize: 12.5, color: '#71717a', marginTop: 2 }}>
                  {activeChart.user_name ? `${activeChart.user_name} · ` : ''}{activeChart.user_email || ''}
                </div>
              </div>
              <button type="button" className="adm-btn adm-btn-icon" onClick={closeChartCard} aria-label="Đóng thẻ lá số">
                <X size={16} />
              </button>
            </div>
            <div className="adm-chart-modal-body">
              <AdminChartCard chart={activeChart} showExportActions={true} fitViewport={true} maxWidth={680} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
