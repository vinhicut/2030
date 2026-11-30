import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { qimenArticles as fallbackQimenArticles } from './qimenArticles';
import { qimenOriginalDetails } from './qimenOriginalDetails';
import './QimenArticles.css';
import '../bai-viet/CategoryPage.css';

const articlePath = (slug) => `/ky-mon-don-giap/${slug}`;

function normalizeQimenItem(row) {
  if (!row) return null;
  const paragraphs = Array.isArray(row.details)
    ? row.details
    : String(row.content || '')
        .split(/\n\s*\n/)
        .map((p) => p.trim())
        .filter(Boolean);
  return {
    slug: row.slug,
    name: row.name || row.title,
    title: row.title || `Sao ${row.name}: luận giải vận trình và điều cần lưu ý`,
    group_name: row.group_name || 'Cửu Diệu Vận Trị',
    type: row.nature_type || row.type || '',
    months: row.months || '',
    focus: row.focus || '',
    verse: row.verse || '',
    intro: row.intro || '',
    details: paragraphs.length ? paragraphs : (qimenOriginalDetails[row.slug] || []),
    cover_image: row.cover_image || `/qimen/${row.slug}.webp`,
  };
}

export default function QimenArticles() {
  const { slug } = useParams();
  const [articles, setArticles] = useState(() => fallbackQimenArticles.map(normalizeQimenItem));

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/articles/qimen', { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (json?.status === 'success' && Array.isArray(json.data) && json.data.length > 0) {
          setArticles(json.data.map(normalizeQimenItem));
        }
      })
      .catch(() => {
        // Giữ nguyên dữ liệu tĩnh fallback an toàn khi offline
      });
    return () => controller.abort();
  }, []);

  const selected = articles.find((article) => article.slug === slug);

  if (slug && !selected) {
    return (
      <section className="qimen-page">
        <h1>Không tìm thấy bài viết</h1>
        <Link to="/ky-mon-don-giap">Quay lại chuyên mục Kỳ Môn</Link>
      </section>
    );
  }

  if (selected) {
    return (
      <main className="qimen-page">
        <nav className="qimen-breadcrumb">
          <Link to="/">Trang chủ</Link><span>›</span>
          <Link to="/ky-mon-don-giap">Kỳ Môn</Link><span>›</span>
          <span>{selected.name}</span>
        </nav>
        <article className="qimen-article">
          <img className="qimen-cover" src={selected.cover_image} alt={`Minh họa ${selected.name}`} />
          <span className="qimen-label">{selected.group_name.toUpperCase()}</span>
          <h1>{selected.title}</h1>
          <div className="qimen-meta">Chuyên mục Kỳ Môn <span>·</span> Tử Vi Hồng Ân</div>
          {selected.verse && <blockquote>{selected.verse}</blockquote>}
          {selected.intro && <p className="qimen-lead">{selected.intro}</p>}
          {(selected.type || selected.months || selected.focus) && (
            <section>
              <h2>Thông tin chính</h2>
              <dl>
                {selected.type && <div><dt>Tính chất</dt><dd>{selected.type}</dd></div>}
                {selected.months && <div><dt>Tháng cần lưu ý</dt><dd>{selected.months}</dd></div>}
                {selected.focus && <div><dt>Trọng tâm</dt><dd>{selected.focus}</dd></div>}
              </dl>
            </section>
          )}
          <section className="qimen-detail-text">
            <h2>Luận giải chi tiết</h2>
            {selected.details.map((detail, idx) => <p key={idx}>{detail}</p>)}
          </section>
          <Link className="qimen-back" to="/ky-mon-don-giap">← Xem các bài khác trong Kỳ Môn</Link>
        </article>
      </main>
    );
  }

  const [featured, ...posts] = articles;

  return (
    <main className="category-page qimen-category-page">
      <div className="cat-breadcrumb"><Link to="/">Trang chủ</Link>{' › '}<span>Kỳ Môn - Cửu Diệu</span></div>
      <h1 className="cat-title">KỲ MÔN - CỬU DIỆU VẬN TRỊ</h1>
      {featured && (
        <div className="cat-hero-grid">
          <Link to={articlePath(featured.slug)} className="cat-card cat-card--large">
            <img src={featured.cover_image} alt={`Minh họa ${featured.name}`} />
            <div className="cat-card-overlay">
              <span className="cat-tag">{featured.group_name.toUpperCase()}</span>
              <h2>{featured.title}</h2>
              <div className="cat-meta">Tử Vi Hồng Ân</div>
            </div>
          </Link>
          <div className="cat-hero-side">
            {posts.slice(0, 4).map((article) => (
              <Link key={article.slug} to={articlePath(article.slug)} className="cat-card cat-card--sm">
                <img src={article.cover_image} alt={`Minh họa ${article.name}`} />
                <div className="cat-card-overlay">
                  <span className="cat-tag">{article.group_name.toUpperCase()}</span>
                  <h3>{article.name}</h3>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}
      <div className="cat-body">
        <div className="cat-grid">
          {posts.slice(4).map((article) => (
            <Link key={article.slug} to={articlePath(article.slug)} className="cat-card cat-card--grid">
              <img src={article.cover_image} alt={`Minh họa ${article.name}`} />
              <div className="cat-card-body">
                <span className="cat-tag">{article.group_name.toUpperCase()}</span>
                <h3>{article.title}</h3>
                <div className="cat-meta">Tử Vi Hồng Ân</div>
              </div>
            </Link>
          ))}
        </div>
        <aside className="cat-sidebar">
          <h4>CÁC BÀI VIẾT</h4>
          <div className="cat-recommendations">
            {articles.map((article) => (
              <Link key={article.slug} to={articlePath(article.slug)} className="cat-recommendation">
                <span>{article.name}</span>
              </Link>
            ))}
          </div>
        </aside>
      </div>
    </main>
  );
}
