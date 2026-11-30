import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BookOpen, MessageCircle, RefreshCw, ScrollText, Search, Send, UserRound } from 'lucide-react';
import { adminRequest, formatBirthSummary, formatDateTimeVN, formatVND } from '../services/adminApi';

const QUICK_REPLIES = [
  { key: '/chao', label: 'Chào khách', text: 'Chào bạn, Tử Vi Hồng Ân đã nhận được tin nhắn và đang xem thông tin hỗ trợ bạn ngay ạ.' },
  { key: '/laso', label: 'Nhờ gửi ngày sinh', text: 'Bạn vui lòng cho mình xin ngày, tháng, năm sinh (ghi rõ Dương lịch hay Âm lịch), giờ sinh và giới tính để mình kiểm tra lá số nhé.' },
  { key: '/zalo', label: 'Hẹn tư vấn 1-1', text: 'Với gói Luận giải Trực tiếp 1-1 cùng Thầy, bạn có thể nhắn trực tiếp qua Zalo chính thức của Tử Vi Hồng Ân để sắp xếp lịch thuận tiện nhất ạ.' },
];

export default function AdminInboxView({ onUnreadChange }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [conversations, setConversations] = useState([]);
  const [selectedId, setSelectedId] = useState(() => {
    const q = searchParams.get('customer');
    return q ? Number(q) : null;
  });
  const [messages, setMessages] = useState([]);
  const [context, setContext] = useState(null);
  const [filterMode, setFilterMode] = useState('all');
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const threadEndRef = useRef(null);

  const loadConversations = useCallback(async () => {
    try {
      const res = await adminRequest('/api/admin/chat/conversations');
      const list = res.data || [];
      setConversations(list);
      const totalUnread = list.reduce((sum, item) => sum + Number(item.unread_count || 0), 0);
      if (onUnreadChange) onUnreadChange(totalUnread);
      setSelectedId((prev) => {
        if (prev && list.some((c) => c.customer_id === prev)) return prev;
        return list[0]?.customer_id || null;
      });
      setError('');
    } catch (err) {
      setError(err.message || 'Không tải được danh sách hội thoại.');
    }
  }, [onUnreadChange]);

  const loadThreadAndContext = useCallback(async (customerId) => {
    if (!customerId) {
      setMessages([]);
      setContext(null);
      return;
    }
    try {
      const [msgRes, ctxRes] = await Promise.all([
        adminRequest(`/api/admin/chat/conversations/${customerId}/messages`),
        adminRequest(`/api/admin/chat/conversations/${customerId}/context`).catch(() => ({ data: null })),
      ]);
      setMessages(msgRes.data || []);
      setContext(ctxRes?.data || null);
      // Cập nhật lại badge chưa đọc sau khi mở hội thoại
      setConversations((prev) =>
        prev.map((c) => (c.customer_id === customerId ? { ...c, unread_count: 0 } : c)),
      );
    } catch (err) {
      setError(err.message || 'Không tải được nội dung hội thoại.');
    }
  }, []);

  useEffect(() => {
    loadConversations();
    // Adaptive polling: 8 giây khi tab đang mở, tạm dừng khi ẩn tab
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadConversations();
      }
    }, 8000);
    return () => window.clearInterval(timer);
  }, [loadConversations]);

  useEffect(() => {
    if (selectedId) {
      loadThreadAndContext(selectedId);
    }
  }, [selectedId, loadThreadAndContext]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const filteredConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations.filter((c) => {
      if (filterMode === 'unread' && Number(c.unread_count || 0) === 0) return false;
      if (!q) return true;
      return [c.display_name, c.email, c.last_message].some((v) => String(v || '').toLowerCase().includes(q));
    });
  }, [conversations, filterMode, search]);

  const activeConversation = conversations.find((c) => c.customer_id === selectedId) || null;

  const handleSelect = (cid) => {
    setSelectedId(cid);
    setSearchParams({ customer: String(cid) }, { replace: true });
  };

  const handleSend = async (e) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || !selectedId || sending) return;
    setSending(true);
    setError('');
    try {
      const res = await adminRequest(`/api/admin/chat/conversations/${selectedId}/messages`, {
        method: 'POST',
        body: { message: text },
      });
      setDraft('');
      setMessages((prev) => [...prev, res.data]);
      loadConversations();
    } catch (err) {
      setError(err.message || 'Không gửi được phản hồi.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="adm-inbox-grid">
      {/* Cột 1: Hàng đợi Hội thoại */}
      <div className="adm-inbox-col">
        <div className="adm-inbox-head">
          <strong style={{ fontSize: 14 }}>Hội thoại ({conversations.length})</strong>
          <button type="button" className="adm-btn adm-btn-icon" onClick={loadConversations} title="Làm mới">
            <RefreshCw size={14} />
          </button>
        </div>
        <div style={{ padding: '10px 10px 6px', borderBottom: '1px solid var(--adm-border)' }}>
          <div className="adm-search-box" style={{ width: '100%', height: 32, marginBottom: 8 }}>
            <Search size={14} color="#71717a" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Tìm kiếm…" />
          </div>
          <div className="adm-chips">
            <button type="button" className={`adm-chip ${filterMode === 'all' ? 'active' : ''}`} onClick={() => setFilterMode('all')}>
              Tất cả
            </button>
            <button type="button" className={`adm-chip ${filterMode === 'unread' ? 'active' : ''}`} onClick={() => setFilterMode('unread')}>
              Chưa đọc
            </button>
          </div>
        </div>
        <div className="adm-inbox-scroll">
          {filteredConversations.length === 0 ? (
            <div className="adm-empty">Không có hội thoại phù hợp.</div>
          ) : (
            filteredConversations.map((c) => (
              <button
                key={c.customer_id}
                type="button"
                className={`adm-conv-item ${c.customer_id === selectedId ? 'active' : ''}`}
                onClick={() => handleSelect(c.customer_id)}
              >
                <div className="adm-avatar">
                  {c.avatar_url ? <img src={c.avatar_url} alt="" /> : (c.display_name || '?').slice(0, 1).toUpperCase()}
                </div>
                <div style={{ minWidth: 0, flex: 1, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <strong style={{ fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {c.display_name}
                  </strong>
                  {Number(c.unread_count) > 0 && <span className="adm-nav-count">{c.unread_count}</span>}
                </div>
              </button>
            ))
          )}
        </div>
      </div>

      {/* Cột 2: Khung Chat Chính */}
      <div className="adm-inbox-col">
        {!activeConversation ? (
          <div className="adm-empty" style={{ margin: 'auto' }}>
            <MessageCircle size={28} color="#a1a1aa" style={{ marginBottom: 8 }} />
            <div>Chọn một cuộc hội thoại ở cột trái để bắt đầu trả lời khách hàng.</div>
          </div>
        ) : (
          <>
            <div className="adm-inbox-head">
              <div>
                <strong style={{ fontSize: 14.5 }}>{activeConversation.display_name}</strong>
                <div style={{ fontSize: 12, color: '#71717a' }}>{activeConversation.email}</div>
              </div>
            </div>

            {error && <div className="adm-alert error" style={{ margin: '10px 14px 0' }}>{error}</div>}

            <div className="adm-inbox-scroll" style={{ padding: '14px 16px' }}>
              {messages.length === 0 ? (
                <div className="adm-empty">Chưa có tin nhắn trong cuộc hội thoại này.</div>
              ) : (
                messages.map((m) => (
                  <div key={m.id} className={`adm-msg-bubble ${m.sender_role === 'manager' ? 'is-manager' : ''}`}>
                    <div style={{ fontSize: 11.5, fontWeight: 600, marginBottom: 3, opacity: 0.75 }}>
                      {m.sender_role === 'manager' ? 'Quản trị viên' : m.sender_name}
                    </div>
                    <div style={{ whiteSpace: 'pre-wrap' }}>{m.message}</div>
                    <time>{formatDateTimeVN(m.created_at)}</time>
                  </div>
                ))
              )}
              <div ref={threadEndRef} />
            </div>

            <form className="adm-inbox-compose" onSubmit={handleSend}>
              <div style={{ display: 'flex', gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
                {QUICK_REPLIES.map((qr) => (
                  <button
                    key={qr.key}
                    type="button"
                    className="adm-btn adm-btn-sm"
                    onClick={() => setDraft((prev) => (prev ? `${prev}\n${qr.text}` : qr.text))}
                  >
                    {qr.label}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <textarea
                  className="adm-textarea"
                  rows={2}
                  maxLength={2000}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      handleSend(e);
                    }
                  }}
                  placeholder="Nhập phản hồi cho khách hàng… (Enter để gửi, Shift+Enter xuống dòng)"
                />
                <button type="submit" className="adm-btn adm-btn-primary" style={{ height: 'auto' }} disabled={!draft.trim() || sending}>
                  <Send size={15} /> Gửi
                </button>
              </div>
            </form>
          </>
        )}
      </div>

      {/* Cột 3: Hồ sơ khách hàng & Lá số gần nhất */}
      <div className="adm-inbox-col" style={{ background: 'var(--adm-surface-subtle)' }}>
        <div className="adm-inbox-head">
          <strong style={{ fontSize: 13.5, display: 'flex', alignItems: 'center', gap: 6 }}>
            <UserRound size={15} /> Hồ sơ khách hàng
          </strong>
        </div>
        <div className="adm-inbox-scroll" style={{ padding: 14 }}>
          {!context ? (
            <div className="adm-empty">Chọn hội thoại để xem lá số &amp; lịch sử khách hàng.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="adm-panel" style={{ padding: 12 }}>
                <div style={{ fontSize: 12, color: '#71717a', marginBottom: 4 }}>Tài khoản &amp; Số dư</div>
                <div style={{ fontWeight: 600 }}>{context.user?.name || context.customer_account?.display_name}</div>
                <div style={{ fontSize: 12, color: '#71717a', marginBottom: 8 }}>{context.customer_account?.email}</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <span className="adm-badge adm-badge-neutral">Số dư AI: {context.user?.ai_credits ?? 0} lượt</span>
                  <span className="adm-badge adm-badge-neutral">Đăng nhập: {context.customer_account?.login_count || 1} lần</span>
                </div>
              </div>

              <div className="adm-panel" style={{ padding: 12 }}>
                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <ScrollText size={14} /> Lá số gần nhất ({context.recent_charts?.length || 0})
                </div>
                {!context.recent_charts?.length ? (
                  <div style={{ fontSize: 12.5, color: '#71717a' }}>Khách chưa lưu lá số nào.</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {context.recent_charts.slice(0, 4).map((ch) => (
                      <div key={ch.id} style={{ padding: 8, border: '1px solid var(--adm-border)', borderRadius: 6, background: '#fff' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                          <strong style={{ fontSize: 12.5 }}>{ch.ho_ten}</strong>
                          <code className="adm-code">{ch.chart_code}</code>
                        </div>
                        <div style={{ fontSize: 11.5, color: '#71717a', margin: '3px 0 6px' }}>{formatBirthSummary(ch)}</div>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button type="button" className="adm-btn adm-btn-sm" onClick={() => navigate(`/quan-ly/la-so?id=${ch.id}`)}>
                            Xem lá số
                          </button>
                          {ch.reading && (
                            <button type="button" className="adm-btn adm-btn-sm" onClick={() => navigate(`/quan-ly/luan-giai?id=${ch.reading.id}`)}>
                              <BookOpen size={12} /> Mở bài luận
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {context.recent_orders?.length > 0 && (
                <div className="adm-panel" style={{ padding: 12 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Đơn thanh toán ({context.recent_orders.length})</div>
                  {context.recent_orders.slice(0, 3).map((ord) => (
                    <div key={ord.order_code} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, padding: '4px 0', borderBottom: '1px solid var(--adm-border)' }}>
                      <span><code className="adm-code">{ord.order_code}</code></span>
                      <span className="adm-tabular">{formatVND(ord.amount)} · <strong>{ord.status}</strong></span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
