import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, Search } from 'lucide-react';
import { adminRequest, formatBirthSummary, formatDateTimeVN } from '../services/adminApi';
import AdminChartCard from '../components/AdminChartCard';
import { formatMarkdownToHtml } from '../../../features/astrology/AiInterpretationGeminiView';
import '../../../features/astrology/AiInterpretationGeminiView.css';

function getBirthParts(r = {}) {
  const day = r.ngay_sinh !== undefined && r.ngay_sinh !== null ? String(r.ngay_sinh).padStart(2, '0') : '';
  const month = r.thang_sinh !== undefined && r.thang_sinh !== null ? String(r.thang_sinh).padStart(2, '0') : '';
  const year = r.nam_sinh || '';
  const hasDate = Boolean(day && month && year);
  const hour = r.gio_sinh !== undefined && r.gio_sinh !== null ? String(r.gio_sinh).padStart(2, '0') : '--';
  const minute = r.phut_sinh !== undefined && r.phut_sinh !== null ? String(r.phut_sinh).padStart(2, '0') : '00';
  return {
    date: hasDate ? `${day}/${month}/${year}` : '—',
    time: hasDate ? `${hour}:${minute}` : '—',
    gender: r.gioi_tinh || '—',
    cal: hasDate ? (r.loai_lich === 'am_lich' ? 'Âm lịch' : 'Dương lịch') : '—',
    limitYear: r.nam_xem_han ? `Hạn ${r.nam_xem_han}` : '—',
  };
}

export default function ReadingEditorWorkspace() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [readings, setReadings] = useState([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [activeId, setActiveId] = useState(() => {
    const q = searchParams.get('id');
    return q ? Number(q) : null;
  });
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const requestedIdRef = useRef(null);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ limit: '80', offset: '0' });
      if (search.trim()) qs.set('search', search.trim());
      const res = await adminRequest(`/api/admin/readings?${qs.toString()}`);
      setReadings(res.data || []);
      setTotal(Number(res.total || 0));
    } catch (err) {
      setError(err.message || 'Không tải được danh sách bài luận giải.');
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    const t = window.setTimeout(() => loadList(), 220);
    return () => window.clearTimeout(t);
  }, [loadList]);

  const openReading = useCallback(async (rid) => {
    const numId = Number(rid);
    if (!numId) return;
    requestedIdRef.current = numId;
    setError('');
    setActiveId(numId);
    setDetail(null);
    setDetailLoading(true);
    if (searchParams.get('id') !== String(numId)) {
      setSearchParams({ id: String(numId) }, { replace: true });
    }
    try {
      const res = await adminRequest(`/api/admin/readings/${numId}`);
      if (requestedIdRef.current === numId) {
        setDetail(res.data || null);
      }
    } catch (err) {
      if (requestedIdRef.current === numId) {
        setError(err.message || 'Không tải được chi tiết bài luận giải.');
      }
    } finally {
      if (requestedIdRef.current === numId) {
        setDetailLoading(false);
      }
    }
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    const qid = Number(searchParams.get('id') || 0);
    if (qid && requestedIdRef.current !== qid) {
      openReading(qid);
    }
  }, [searchParams, openReading]);

  const handleBack = () => {
    requestedIdRef.current = null;
    setActiveId(null);
    setDetail(null);
    setError('');
    setSearchParams({}, { replace: true });
  };

  const formattedReadingHtml = useMemo(() => {
    if (!detail?.reading_markdown) return '';
    return formatMarkdownToHtml(detail.reading_markdown, { allowAutoToc: true });
  }, [detail?.reading_markdown]);

  // Giao diện xem chi tiết bài luận giải (giữ nguyên 100% định dạng trang /luan-giai-ai + tờ lá số lập lại ở đầu bài)
  if (activeId) {
    const chartRef = detail?.chart || null;
    const displayName = chartRef?.ho_ten || detail?.customer_name || 'Đương số';
    const chartCode = chartRef?.chart_code || detail?.chart_code || '';
    const birthSummary = chartRef ? formatBirthSummary(chartRef) : '—';
    const accountLabel = [detail?.customer_name, detail?.customer_email].filter(Boolean).join(' · ') || '—';

    return (
      <div className="adm-view">
        <div className="adm-reading-detail-nav">
          <button type="button" className="adm-btn" onClick={handleBack}>
            <ArrowLeft size={14} /> Quay lại
          </button>
        </div>

        <div className="adm-view-scroll">
          <div className="adm-reading-detail">
            {error && <div className="adm-alert error" role="alert">{error}</div>}

            {detailLoading || !detail ? (
              <div className="adm-empty">Đang tải bài luận giải và dữ liệu lá số…</div>
            ) : (
              <>
                <header className="adm-reading-header">
                  <div className="adm-reading-header-title">
                    <h1>{displayName}</h1>
                    {chartCode && <code className="adm-code">{chartCode}</code>}
                  </div>
                  <div className="adm-reading-header-meta">
                    <div>
                      <span className="adm-meta-label">Thông tin đương số:</span>{' '}
                      <strong className="adm-tabular">
                        {birthSummary}{chartRef?.nam_xem_han ? ` · Xem hạn ${chartRef.nam_xem_han}` : ''}
                      </strong>
                    </div>
                    <div>
                      <span className="adm-meta-label">Tài khoản:</span>{' '}
                      <strong>{accountLabel}</strong>
                    </div>
                  </div>
                </header>

                <div className="adm-reading-content-wrap">
                  {chartRef && (
                    <div className="adm-reading-chart-stage">
                      <AdminChartCard
                        chart={{ ...chartRef, chart_code: chartCode }}
                        showExportActions={false}
                        maxWidth={680}
                      />
                    </div>
                  )}

                  <article className="gemini-reading-body adm-reading-article">
                    <div dangerouslySetInnerHTML={{ __html: formattedReadingHtml }} />
                  </article>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Màn hình danh sách bài luận giải
  return (
    <div className="adm-view">
      <header className="adm-page-head">
        <div>
          <h1>Bài luận giải lá số khách hàng</h1>
        </div>
      </header>

      {error && <div className="adm-alert error" role="alert">{error}</div>}

      <div className="adm-toolbar">
        <div className="adm-search-box">
          <Search size={15} color="#71717a" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm mã lá số, họ tên…"
          />
        </div>
        <span className="adm-tabular" style={{ fontSize: 12.5, color: '#71717a' }}>Tổng: {total} bài luận giải</span>
      </div>

      <div className="adm-table-wrap">
        <table className="adm-table">
          <thead>
            <tr>
              <th>Thông tin</th>
              <th>Tài khoản</th>
              <th className="num">Độ dài</th>
              <th>Cập nhật gần nhất</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={4} className="adm-empty">Đang tải danh sách bài luận giải…</td></tr>
            ) : readings.length === 0 ? (
              <tr><td colSpan={4} className="adm-empty">Chưa có bài luận giải nào.</td></tr>
            ) : (
              readings.map((r) => {
                const bp = getBirthParts(r);
                return (
                  <tr key={r.id} className="adm-row-clickable" onClick={() => openReading(r.id)}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
                        <strong>{r.chart_ho_ten || r.customer_name || 'Đương số'}</strong>
                        <code className="adm-code">{r.chart_code}</code>
                      </div>
                      <div className="adm-birth-grid adm-tabular">
                        <span>{bp.date}</span>
                        <span>{bp.time}</span>
                        <span>{bp.gender}</span>
                        <span>{bp.cal}</span>
                        <span>{bp.limitYear}</span>
                      </div>
                    </td>
                    <td>
                      <div style={{ fontSize: 13 }}>{r.customer_name || '—'}</div>
                      <div style={{ fontSize: 12, color: '#71717a' }}>{r.customer_email || '—'}</div>
                    </td>
                    <td className="num">{Number(r.content_chars || 0).toLocaleString('vi-VN')} ký tự</td>
                    <td className="adm-tabular" style={{ fontSize: 12.5, color: '#71717a', whiteSpace: 'nowrap' }}>
                      {formatDateTimeVN(r.updated_at)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
