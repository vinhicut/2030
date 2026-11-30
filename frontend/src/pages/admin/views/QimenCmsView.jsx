import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Eye, ImagePlus, Plus, RefreshCw, Save, Search, Send, Trash2 } from 'lucide-react';
import { adminRequest, formatDateTimeVN } from '../services/adminApi';

const EMPTY_QIMEN = {
  name: '',
  title: '',
  slug: '',
  group_name: 'Cửu Diệu Vận Trị',
  nature_type: '',
  months: '',
  focus: '',
  verse: '',
  intro: '',
  content: '',
  cover_image: '',
  status: 'draft',
  version: 1,
};

const GROUPS = ['Tất cả', 'Cửu Diệu Vận Trị', 'Bát Môn', 'Cửu Tinh', 'Bát Thần', 'Tài liệu chuyên sâu'];

export default function QimenCmsView() {
  const [searchParams] = useSearchParams();
  const [articles, setArticles] = useState([]);
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState('Tất cả');
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_QIMEN);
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
      if (groupFilter !== 'Tất cả') qs.set('group', groupFilter);
      const res = await adminRequest(`/api/admin/cms/qimen?${qs.toString()}`);
      setArticles(res.data || []);
    } catch (err) {
      setError(err.message || 'Không tải được danh sách bài viết Kỳ Môn.');
    } finally {
      setLoading(false);
    }
  }, [search, groupFilter]);

  useEffect(() => {
    const t = window.setTimeout(() => loadArticles(), 200);
    return () => window.clearTimeout(t);
  }, [loadArticles]);

  const selectArticle = useCallback((item) => {
    setEditingId(item.id);
    setForm({
      name: item.name || '',
      title: item.title || '',
      slug: item.slug || '',
      group_name: item.group_name || 'Cửu Diệu Vận Trị',
      nature_type: item.nature_type || '',
      months: item.months || '',
      focus: item.focus || '',
      verse: item.verse || '',
      intro: item.intro || '',
      content: item.content || '',
      cover_image: item.cover_image || '',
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
    setForm(EMPTY_QIMEN);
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
      setNotice('Đã tải ảnh minh họa lên máy chủ.');
    } catch (err) {
      setError(err.message || 'Không tải ảnh lên được.');
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (targetStatus = form.status) => {
    if (!form.title.trim()) {
      setError('Vui lòng nhập tiêu đề bài viết Kỳ Môn.');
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
      const res = await adminRequest(editingId ? `/api/admin/cms/qimen/${editingId}` : '/api/admin/cms/qimen', {
        method: editingId ? 'PUT' : 'POST',
        body: payload,
      });
      const saved = res.data;
      setEditingId(saved.id);
      setForm((prev) => ({ ...prev, slug: saved.slug, status: saved.status, version: Number(saved.version || 1) }));
      setNotice(targetStatus === 'published' ? 'Đã xuất bản bài viết lên chuyên mục Kỳ Môn.' : 'Đã lưu bản nháp Kỳ Môn.');
      loadArticles();
    } catch (err) {
      if (err.status === 409) {
        setError('Xung đột phiên bản (HTTP 409): Bài viết đã được chỉnh sửa ở nơi khác. Hãy bấm Làm mới trước khi lưu.');
      } else {
        setError(err.message || 'Không lưu được bài viết Kỳ Môn.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`Xóa bài viết Kỳ Môn “${item.title}”?`)) return;
    try {
      await adminRequest(`/api/admin/cms/qimen/${item.id}`, { method: 'DELETE' });
      if (editingId === item.id) startNew();
      setNotice('Đã xóa bài viết Kỳ Môn.');
      loadArticles();
    } catch (err) {
      setError(err.message || 'Không thể xóa bài viết.');
    }
  };

  return (
    <div className="adm-view">
      <header className="adm-page-head">
        <div>
          <h1>Chuyên mục Kỳ Môn Độn Giáp</h1>
          <p>Quản lý bài viết Cửu Diệu Vận Trị, Bát Môn, Cửu Tinh, Bát Thần và tài liệu chuyên sâu (lưu trữ tại <code className="adm-code">qimen_articles</code>).</p>
        </div>
        <div className="adm-head-actions">
          <button type="button" className="adm-btn" onClick={loadArticles} disabled={loading}>
            <RefreshCw size={14} /> Làm mới
          </button>
          <button type="button" className="adm-btn" onClick={startNew}>
            <Plus size={14} /> Bài Kỳ Môn mới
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
        {/* Cột Trái: Danh sách bài viết Kỳ Môn */}
        <aside className="adm-panel adm-panel-flex">
          <div style={{ padding: 12, borderBottom: '1px solid var(--adm-border)', flexShrink: 0 }}>
            <div className="adm-search-box" style={{ width: '100%', height: 32, marginBottom: 8 }}>
              <Search size={14} color="#71717a" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Tìm bài viết…" />
            </div>
            <select className="adm-select" value={groupFilter} onChange={(e) => setGroupFilter(e.target.value)}>
              {GROUPS.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>
          <div className="adm-panel-scroll">
            {loading ? (
              <div className="adm-empty">Đang tải…</div>
            ) : articles.length === 0 ? (
              <div className="adm-empty">Chưa có bài viết nào.</div>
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
                    <strong style={{ fontSize: 13 }}>{item.name || item.title}</strong>
                    <span className={`adm-badge ${item.status === 'published' ? 'adm-badge-positive' : 'adm-badge-warning'}`}>
                      {item.status === 'published' ? 'Đã đăng' : 'Nháp'}
                    </span>
                  </div>
                  <div style={{ fontSize: 11.5, color: '#71717a', marginTop: 3 }}>{item.group_name} · v{item.version || 1}</div>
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

        {/* Cột Phải: Trình biên tập chuyên biệt Kỳ Môn */}
        <section className="adm-panel" style={{ padding: 18 }}>
          {preview ? (
            <article style={{ fontFamily: 'var(--adm-serif)', lineHeight: 1.75 }}>
              {form.cover_image && (
                <img src={form.cover_image} alt="" style={{ width: '100%', maxHeight: 280, objectFit: 'cover', borderRadius: 8, marginBottom: 14 }} />
              )}
              <div style={{ fontSize: 12, fontWeight: 700, color: '#8b1d1d', letterSpacing: '0.06em' }}>{form.group_name.toUpperCase()}</div>
              <h2 style={{ margin: '6px 0 10px', fontSize: 24 }}>{form.title || 'Tiêu đề bài Kỳ Môn'}</h2>
              {form.verse && (
                <blockquote style={{ margin: '14px 0', padding: '12px 16px', borderLeft: '3px solid #8b1d1d', background: '#faf8f4', whiteSpace: 'pre-line', fontStyle: 'italic' }}>
                  {form.verse}
                </blockquote>
              )}
              {form.intro && <p style={{ fontWeight: 500 }}>{form.intro}</p>}
              <div style={{ whiteSpace: 'pre-wrap' }}>{form.content}</div>
            </article>
          ) : (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className="adm-field">
                  <label>Tên đối tượng / Sao (ví dụ: La Hầu, Bát Môn)</label>
                  <input className="adm-input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                </div>
                <div className="adm-field">
                  <label>Nhóm chuyên mục Kỳ Môn</label>
                  <select className="adm-select" value={form.group_name} onChange={(e) => setForm({ ...form, group_name: e.target.value })}>
                    {GROUPS.filter((g) => g !== 'Tất cả').map((g) => <option key={g} value={g}>{g}</option>)}
                  </select>
                </div>
              </div>

              <div className="adm-field">
                <label>Tiêu đề đầy đủ</label>
                <input className="adm-input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Ví dụ: Sao La Hầu: luận giải vận trình và điều cần lưu ý" />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className="adm-field">
                  <label>Đường dẫn (slug)</label>
                  <input className="adm-input" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} placeholder="Tự sinh từ tên/tiêu đề nếu để trống" />
                </div>
                <div className="adm-field">
                  <label>Ảnh minh họa</label>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input className="adm-input" value={form.cover_image} onChange={(e) => setForm({ ...form, cover_image: e.target.value })} placeholder="/qimen/la-hau.webp hoặc tải ảnh" />
                    <button type="button" className="adm-btn" onClick={() => fileRef.current?.click()} disabled={uploading}>
                      <ImagePlus size={14} />
                    </button>
                    <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => handleUploadCover(e.target.files?.[0])} />
                  </div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                <div className="adm-field">
                  <label>Tính chất Cát/Hung</label>
                  <input className="adm-input" value={form.nature_type} onChange={(e) => setForm({ ...form, nature_type: e.target.value })} placeholder="Đại cát tinh · hành Hỏa" />
                </div>
                <div className="adm-field">
                  <label>Tháng cần lưu ý</label>
                  <input className="adm-input" value={form.months} onChange={(e) => setForm({ ...form, months: e.target.value })} placeholder="Tháng Giêng và tháng Bảy" />
                </div>
                <div className="adm-field">
                  <label>Trọng tâm luận đoán</label>
                  <input className="adm-input" value={form.focus} onChange={(e) => setForm({ ...form, focus: e.target.value })} placeholder="Công danh, học hành…" />
                </div>
              </div>

              <div className="adm-field">
                <label>Câu kệ / Thơ phú cổ thư (Verse)</label>
                <textarea className="adm-textarea" rows={4} value={form.verse} onChange={(e) => setForm({ ...form, verse: e.target.value })} placeholder="Nhập bài phú cổ thư (mỗi câu 1 dòng)…" />
              </div>

              <div className="adm-field">
                <label>Đoạn dẫn nhập (Intro)</label>
                <textarea className="adm-textarea" rows={2} value={form.intro} onChange={(e) => setForm({ ...form, intro: e.target.value })} />
              </div>

              <div className="adm-field" style={{ marginBottom: 0 }}>
                <label>Nội dung luận giải chi tiết (phân tách đoạn bằng dòng trống)</label>
                <textarea className="adm-textarea" rows={10} value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} />
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
