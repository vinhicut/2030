import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, Compass, FileText, ScrollText, Search, Users, X } from 'lucide-react';
import { adminRequest } from '../services/adminApi';

export default function AdminCommandPalette({ open, onClose }) {
  const navigate = useNavigate();
  const inputRef = useRef(null);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState({
    customers: [],
    charts: [],
    readings: [],
    qimen: [],
    buddhism: [],
  });

  useEffect(() => {
    if (!open) return;
    setQuery('');
    const t = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const trimmed = query.trim();
    if (!trimmed) {
      setResults({ customers: [], charts: [], readings: [], qimen: [], buddhism: [] });
      return undefined;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await adminRequest(`/api/admin/global-search?q=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        setResults(res.data || { customers: [], charts: [], readings: [], qimen: [], buddhism: [] });
      } catch (err) {
        if (err.name !== 'AbortError') {
          setResults({ customers: [], charts: [], readings: [], qimen: [], buddhism: [] });
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 220);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, open]);

  if (!open) return null;

  const go = (path) => {
    onClose();
    navigate(path);
  };

  const quickNav = [
    { label: 'Tổng quan vận hành', path: '/quan-ly', icon: Search },
    { label: 'Hội thoại khách hàng (Inbox 3 cột)', path: '/quan-ly/hoi-thoai', icon: Users },
    { label: 'Hồ sơ khách hàng 360°', path: '/quan-ly/khach-hang', icon: Users },
    { label: 'Dữ liệu khách hàng & Phân loại', path: '/quan-ly/du-lieu-khach', icon: Users },
    { label: 'Kho lá số khách hàng', path: '/quan-ly/la-so', icon: ScrollText },
    { label: 'Quản lý bài luận giải lá số', path: '/quan-ly/luan-giai', icon: FileText },
    { label: 'Chuyên mục Kỳ Môn Độn Giáp', path: '/quan-ly/ky-mon', icon: Compass },
    { label: 'Chuyên mục Phật Pháp Ứng Dụng', path: '/quan-ly/phat-phap', icon: BookOpen },
  ];

  const hasSearch = query.trim().length > 0;
  const totalFound =
    results.customers.length +
    results.charts.length +
    results.readings.length +
    results.qimen.length +
    results.buddhism.length;

  return (
    <div className="adm-cmd-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="adm-cmd-dialog" role="dialog" aria-modal="true" aria-label="Tìm kiếm nhanh quản trị">
        <div className="adm-cmd-input-row">
          <Search size={17} color="#71717a" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}
            placeholder="Tìm tên khách hàng, email, mã lá số HA-..., bài Kỳ Môn hoặc Phật Pháp…"
          />
          <button type="button" className="adm-btn adm-btn-icon" onClick={onClose} aria-label="Đóng">
            <X size={15} />
          </button>
        </div>

        <div className="adm-cmd-results">
          {!hasSearch && (
            <>
              <div className="adm-cmd-section-title">Điều hướng nhanh</div>
              {quickNav.map((item) => {
                const Icon = item.icon;
                return (
                  <button key={item.path} type="button" className="adm-cmd-item" onClick={() => go(item.path)}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                      <Icon size={15} color="#71717a" />
                      {item.label}
                    </span>
                    <span className="adm-kbd">Mở</span>
                  </button>
                );
              })}
            </>
          )}

          {hasSearch && loading && <div className="adm-empty">Đang tìm kiếm trên toàn hệ thống…</div>}

          {hasSearch && !loading && totalFound === 0 && (
            <div className="adm-empty">Không tìm thấy kết quả khớp với “{query}”.</div>
          )}

          {hasSearch && !loading && results.customers.length > 0 && (
            <>
              <div className="adm-cmd-section-title">Khách hàng</div>
              {results.customers.map((c) => (
                <button
                  key={`c-${c.id}`}
                  type="button"
                  className="adm-cmd-item"
                  onClick={() => go(`/quan-ly/khach-hang?id=${c.id}`)}
                >
                  <span><strong>{c.name || 'Người dùng'}</strong> · <span style={{ color: '#71717a' }}>{c.email}</span></span>
                  <span className="adm-badge adm-badge-neutral">{c.total_charts || 0} lá số</span>
                </button>
              ))}
            </>
          )}

          {hasSearch && !loading && results.charts.length > 0 && (
            <>
              <div className="adm-cmd-section-title">Lá số khách hàng</div>
              {results.charts.map((ch) => (
                <button
                  key={`ch-${ch.id}`}
                  type="button"
                  className="adm-cmd-item"
                  onClick={() => go(`/quan-ly/la-so?id=${ch.id}`)}
                >
                  <span><code className="adm-code">{ch.chart_code}</code> {ch.ho_ten}</span>
                  <span style={{ color: '#71717a', fontSize: 12 }}>{ch.user_email}</span>
                </button>
              ))}
            </>
          )}

          {hasSearch && !loading && results.readings.length > 0 && (
            <>
              <div className="adm-cmd-section-title">Bài luận giải</div>
              {results.readings.map((r) => (
                <button
                  key={`r-${r.id}`}
                  type="button"
                  className="adm-cmd-item"
                  onClick={() => go(`/quan-ly/luan-giai?id=${r.id}`)}
                >
                  <span><code className="adm-code">{r.chart_code}</code> {r.chart_ho_ten || r.customer_name}</span>
                  <span className="adm-badge adm-badge-neutral">v{r.version || 1}</span>
                </button>
              ))}
            </>
          )}

          {hasSearch && !loading && results.qimen.length > 0 && (
            <>
              <div className="adm-cmd-section-title">Chuyên mục Kỳ Môn</div>
              {results.qimen.map((q) => (
                <button
                  key={`q-${q.id}`}
                  type="button"
                  className="adm-cmd-item"
                  onClick={() => go(`/quan-ly/ky-mon?id=${q.id}`)}
                >
                  <span>{q.title}</span>
                  <span className="adm-badge adm-badge-neutral">{q.group_name}</span>
                </button>
              ))}
            </>
          )}

          {hasSearch && !loading && results.buddhism.length > 0 && (
            <>
              <div className="adm-cmd-section-title">Chuyên mục Phật Pháp</div>
              {results.buddhism.map((b) => (
                <button
                  key={`b-${b.id}`}
                  type="button"
                  className="adm-cmd-item"
                  onClick={() => go(`/quan-ly/phat-phap?id=${b.id}`)}
                >
                  <span>{b.title}</span>
                  <span className="adm-badge adm-badge-neutral">{b.sub_category || 'Phật pháp'}</span>
                </button>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
