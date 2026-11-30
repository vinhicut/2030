import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Eye, ImagePlus, Plus, RefreshCw, Save, Search, Send, Trash2 } from 'lucide-react';
import { adminRequest, formatDateTimeVN } from '../services/adminApi';
import ArticleBody from '../../../shared/ui/ArticleBody';

const SUB_CATEGORIES = ['Tất cả', 'Kinh sách', 'Bài giảng', 'Thực hành tỉnh thức', 'Chia sẻ'];

const EMPTY_BUDDHISM = {
  title: '',
  slug: '',
  sub_category: 'Chia sẻ',
  source_ref: '',
  excerpt: '',
  cover_image: '',
  content: '',
  status: 'draft',
  version: 1,
};

export default function BuddhismCmsView() {
  const [searchParams] = useSearchParams();
  const [articles, setArticles] = useState([]);
  const [search, setSearch] = useState('');
  const [subFilter, setSubFilter] = useState('Tất cả');
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_BUDDHISM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const fileRef = useRef(null);

  const loadArticles = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (subFilter !== 'Tất cả') qs.set('sub_category', subFilter);
      const res = await adminRequest(`/api/admin/cms/buddhism?${qs.toString()}`);
      setArticles(res.data || []);
    } catch (err) {
      setError(err.message || 'Không tải được danh sách bài viết Phật Pháp.');
    } finally {
      setLoading(false);
    }
  }, [search, subFilter]);

  useEffect(() => {
    const t = window.setTimeout(() => loadArticles(), 200);
    return () => window.clearTimeout(t);
  }, [loadArticles]);

  const selectArticle = useCallback((item) => {
    setEditingId(item.id);
    setForm({
      title: item.title || '',
      slug: item.slug || '',
      sub_category: item.sub_category || 'Chia sẻ',
      source_ref: item.source_ref || '',
      excerpt: item.excerpt || '',
      cover_image: item.cover_image || '',
      content: item.content || '',
      status: item.status || 'published',
      version: Number(item.version || 1),
    });
    setPreview(false);
    setError('');
    setNotice('');
  }, []);

  useEffect(() => {
    const qid = searchParams.get('id');
    if (qid && articles.length && editingId !== Number(qid)) {
      const found = articles.find((a) => a.id === Number(qid));
      if (found) selectArticle(found);
    }
  }, [searchParams, articles, editingId, selectArticle]);

  const startNew = () => {
    setEditingId(null);
    setForm(EMPTY_BUDDHISM);
    setPreview(false);
    setError('');
    setNotice('');
  };

  const handleUploadCover = async (file) => {
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Không đọc được tệp ảnh.'));
        reader.readAsDataURL(file);
      });
      const res = await adminRequest('/api/admin/article-images', {
        method: 'POST',
        body: { image_data: dataUrl },
      });
      setForm((prev) => ({ ...prev, cover_image: res.data.url }));
      setNotice('Đã tải ảnh bìa lên máy chủ.');
    } catch (err) {
      setError(err.message || 'Không tải ảnh lên được.');
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (targetStatus = form.status) => {
    if (!form.title.trim() || !form.content.trim()) {
      setError('Vui lòng nhập đầy đủ tiêu đề và nội dung bài viết Phật Pháp.');
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const payload = {
        ...form,
        status: targetStatus,
        ...(editingId ? { expected_version: form.version } : {}),
      };
      const res = await adminRequest(editingId ? `/api/admin/cms/buddhism/${editingId}` : '/api/admin/cms/buddhism', {
        method: editingId ? 'PUT' : 'POST',
        body: payload,
      });
      const saved = res.data;
      setEditingId(saved.id);
      setForm((prev) => ({ ...prev, slug: saved.slug, status: saved.status, version: Number(saved.version || 1) }));
      setNotice(targetStatus === 'published' ? 'Đã xuất bản bài viết lên chuyên mục Phật Pháp.' : 'Đã lưu bản nháp Phật Pháp.');
      loadArticles();
    } catch (err) {
      if (err.status === 409) {
        setError('Xung đột phiên bản (HTTP 409): Bài viết đã được chỉnh sửa ở nơi khác. Hãy bấm Làm mới trước khi lưu.');
      } else {
        setError(err.message || 'Không lưu được bài viết Phật Pháp.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`Xóa bài viết Phật Pháp “${item.title}”?`)) return;
    try {
      await adminRequest(`/api/admin/cms/buddhism/${item.id}`, { method: 'DELETE' });
      if (editingId === item.id) startNew();
      setNotice('Đã xóa bài viết Phật Pháp.');
      loadArticles();
    } catch (err) {
      setError(err.message || 'Không thể xóa bài viết.');
    }
  };

  return (
    <div className="adm-view">
      <header className="adm-page-head">
        <div>
          <h1>Chuyên mục Phật Pháp Ứng Dụng</h1>
          <p>Quản lý bài viết, kinh sách và chia sẻ tỉnh thức (lưu trữ độc lập trong <code className="adm-code">buddhism.db</code> theo Phương án A).</p>
        </div>
        <div className="adm-head-actions">
          <button type="button" className="adm-btn" onClick={loadArticles} disabled={loading}>
            <RefreshCw size={14} /> Làm mới
          </button>
          <button type="button" className="adm-btn" onClick={startNew}>
            <Plus size={14} /> Bài Phật Pháp mới
          </button>
          <button type="button" className="adm-btn" onClick={() => setPreview((v) => !v)}>
            <Eye size={14} /> {preview ? 'Soạn thảo' : 'Xem trước'}
          </button>
          <button type="button" className="adm-btn" onClick={() => handleSave('draft')} disabled={saving}>
            <Save size={14} /> Lưu nháp
          </button>
          <button type="button" className="adm-btn adm-btn-primary" onClick={() => handleSave('published')} disabled={saving}>
            <Send size={14} /> Xuất bản
          </button>
        </div>
      </header>

      {error && <div className="adm-alert error" role="alert">{error}</div>}
      {notice && <div className="adm-alert success" role="status">{notice}</div>}

      <div className="adm-split-cms">
        {/* Danh sách bài Phật Pháp */}
        <aside className="adm-panel adm-panel-flex">
          <div style={{ padding: 12, borderBottom: '1px solid var(--adm-border)', flexShrink: 0 }}>
            <div className="adm-search-box" style={{ width: '100%', height: 32, marginBottom: 8 }}>
              <Search size={14} color="#71717a" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Tìm bài viết…" />
            </div>
            <select className="adm-select" value={subFilter} onChange={(e) => setSubFilter(e.target.value)}>
              {SUB_CATEGORIES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div className="adm-panel-scroll">
            {loading ? (
              <div className="adm-empty">Đang tải…</div>
            ) : articles.length === 0 ? (
              <div className="adm-empty">Chưa có bài viết Phật Pháp nào.</div>
            ) : (
              articles.map((item) => (
                <div
                  key={item.id}
                  className="adm-row-clickable"
                  onClick={() => selectArticle(item)}
                  style={{
                    padding: '10px 12px',
                    borderBottom: '1px solid var(--adm-border)',
                    background: editingId === item.id ? '#f3f1ec' : 'transparent',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <strong style={{ fontSize: 13 }}>{item.title}</strong>
                    <span className={`adm-badge ${item.status === 'published' ? 'adm-badge-positive' : 'adm-badge-warning'}`}>
                      {item.status === 'published' ? 'Đã đăng' : 'Nháp'}
                    </span>
                  </div>
                  <div style={{ fontSize: 11.5, color: '#71717a', marginTop: 3 }}>{item.sub_category || 'Chia sẻ'} · v{item.version || 1}</div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 5 }}>
                    <span style={{ fontSize: 11, color: '#71717a' }}>{formatDateTimeVN(item.updated_at)}</span>
                    <button
                      type="button"
                      className="adm-btn adm-btn-sm adm-btn-danger"
                      onClick={(e) => { e.stopPropagation(); handleDelete(item); }}
                      title="Xóa bài"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </aside>

        {/* Trình biên tập Phật Pháp */}
        <section className="adm-panel" style={{ padding: 18 }}>
          {preview ? (
            <article style={{ fontFamily: 'var(--adm-serif)', lineHeight: 1.75 }}>
              {form.cover_image && (
                <img src={form.cover_image} alt="" style={{ width: '100%', maxHeight: 280, objectFit: 'cover', borderRadius: 8, marginBottom: 14 }} />
              )}
              <div style={{ fontSize: 12, fontWeight: 700, color: '#8b1d1d' }}>{form.sub_category.toUpperCase()}</div>
              <h2 style={{ margin: '6px 0 8px', fontSize: 24 }}>{form.title || 'Tiêu đề bài viết Phật Pháp'}</h2>
              {form.source_ref && <div style={{ fontSize: 13, color: '#71717a', marginBottom: 10 }}>Nguồn kinh điển / Pháp sư: {form.source_ref}</div>}
              {form.excerpt && <p style={{ fontStyle: 'italic', color: '#52525b' }}>{form.excerpt}</p>}
              <ArticleBody content={form.content} />
            </article>
          ) : (
            <div>
              <div className="adm-field">
                <label>Tiêu đề bài viết / Kinh sách</label>
                <input className="adm-input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Ví dụ: Tinh thần từ bi trong đời sống hằng ngày" />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                <div className="adm-field">
                  <label>Đường dẫn (slug)</label>
                  <input className="adm-input" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} placeholder="Tự tạo nếu để trống" />
                </div>
                <div className="adm-field">
                  <label>Phân loại nội dung</label>
                  <select className="adm-select" value={form.sub_category} onChange={(e) => setForm({ ...form, sub_category: e.target.value })}>
                    {SUB_CATEGORIES.filter((s) => s !== 'Tất cả').map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div className="adm-field">
                  <label>Nguồn kinh điển / Pháp sư</label>
                  <input className="adm-input" value={form.source_ref} onChange={(e) => setForm({ ...form, source_ref: e.target.value })} placeholder="Kinh Pháp Cú, Thiền sư…" />
                </div>
              </div>

              <div className="adm-field">
                <label>Ảnh bìa tĩnh tâm</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <input className="adm-input" value={form.cover_image} onChange={(e) => setForm({ ...form, cover_image: e.target.value })} placeholder="Dán URL hoặc tải ảnh bìa lên" />
                  <button type="button" className="adm-btn" onClick={() => fileRef.current?.click()} disabled={uploading}>
                    <ImagePlus size={14} /> {uploading ? 'Đang tải…' : 'Tải ảnh'}
                  </button>
                  <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => handleUploadCover(e.target.files?.[0])} />
                </div>
              </div>

              <div className="adm-field">
                <label>Mô tả ngắn (Excerpt)</label>
                <textarea className="adm-textarea" rows={2} value={form.excerpt} onChange={(e) => setForm({ ...form, excerpt: e.target.value })} placeholder="Một vài câu dẫn nhập cho độc giả…" />
              </div>

              <div className="adm-field" style={{ marginBottom: 0 }}>
                <label>Nội dung bài viết (hỗ trợ văn bản thuần hoặc JSON khối rich-text cũ)</label>
                <textarea className="adm-textarea" rows={13} value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} placeholder="Nhập nội dung bài giảng, kinh văn hoặc chia sẻ…" />
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
