import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  Compass,
  Database,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  ScrollText,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { getManagementRoleLabel, isAdminOrDeveloper, isCollaborator } from '../../../shared/utils/authRoles';
import { adminRequest } from '../services/adminApi';
import AdminCommandPalette from '../components/AdminCommandPalette';
import AdminOverviewView from '../views/AdminOverviewView';
import AdminInboxView from '../views/AdminInboxView';
import CustomerDirectoryView from '../views/CustomerDirectoryView';
import ChartManagementView from '../views/ChartManagementView';
import ReadingEditorWorkspace from '../views/ReadingEditorWorkspace';
import QimenCmsView from '../views/QimenCmsView';
import BuddhismCmsView from '../views/BuddhismCmsView';
import SystemGovernanceView from '../views/SystemGovernanceView';
import ArticleManager from '../ArticleManager';
import QuanLy from '../QuanLy';
import './AdminShell.css';

const ADMIN_ROUTE_ORDER = [
  '/quan-ly',
  '/quan-ly/hoi-thoai',
  '/quan-ly/khach-hang',
  '/quan-ly/la-so',
  '/quan-ly/luan-giai',
  '/quan-ly/ky-mon',
  '/quan-ly/phat-phap',
  '/quan-ly/hoc-thuat',
  '/quan-ly/phan-quyen',
];

function getAdminRouteIndex(path) {
  const clean = String(path || '/quan-ly').replace(/\/+$/, '') || '/quan-ly';
  if (clean === '/quan-ly/nguoi-dung') return ADMIN_ROUTE_ORDER.indexOf('/quan-ly/khach-hang');
  if (clean === '/quan-ly/bai-viet') return ADMIN_ROUTE_ORDER.indexOf('/quan-ly/phat-phap');
  if (clean === '/quan-ly/khoa-hoc') return ADMIN_ROUTE_ORDER.indexOf('/quan-ly/hoc-thuat');
  return ADMIN_ROUTE_ORDER.indexOf(clean);
}

export default function AdminShell({ currentUser }) {
  const { pathname } = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const prevRouteIdxRef = useRef(getAdminRouteIndex(pathname));
  const [transitionDir, setTransitionDir] = useState('fade');

  useEffect(() => {
    const nextIdx = getAdminRouteIndex(pathname);
    const prevIdx = prevRouteIdxRef.current;
    if (nextIdx !== -1 && prevIdx !== -1 && nextIdx !== prevIdx) {
      setTransitionDir(nextIdx > prevIdx ? 'down' : 'up');
    } else {
      setTransitionDir('fade');
    }
    prevRouteIdxRef.current = nextIdx;
  }, [pathname]);

  // Phím tắt Ctrl+K / Cmd+K mở Command Palette
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Nếu là tài khoản Cộng tác viên (không phải Admin/Developer) -> hiển thị Cổng Cộng tác viên rút gọn
  const isCollabOnly = isCollaborator(currentUser) && !isAdminOrDeveloper(currentUser);
  const isLevel1 = Number(currentUser?.admin_level || 0) === 1 || currentUser?.role === 'developer';

  useEffect(() => {
    if (isCollabOnly) return undefined;
    let active = true;
    adminRequest('/api/admin/stats')
      .then((res) => {
        if (active && res?.data) setUnreadCount(Number(res.data.unread_messages || 0));
      })
      .catch(() => {});
    return () => { active = false; };
  }, [isCollabOnly, pathname]);

  if (isCollabOnly) {
    return (
      <div style={{ minHeight: '100vh', background: '#f6f5f2', padding: '16px 20px' }}>
        <div style={{ maxWidth: 1120, margin: '0 auto 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Link to="/" className="adm-btn adm-btn-sm"><ArrowLeft size={14} /> Về trang chủ Tử Vi Hồng Ân</Link>
          <span className="adm-badge adm-badge-neutral">Cổng Cộng Tác Viên</span>
        </div>
        <QuanLy currentUser={currentUser} />
      </div>
    );
  }

  const handleLogout = async () => {
    try {
      await adminRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    localStorage.removeItem('tuvi_token');
    localStorage.removeItem('tuvi_user');
    window.location.href = '/';
  };

  const navGroups = [
    {
      label: 'Điều hành',
      items: [
        { to: '/quan-ly', end: true, label: 'Tổng quan', icon: LayoutDashboard },
        { to: '/quan-ly/hoi-thoai', label: 'CSKH', icon: MessageCircle, count: unreadCount },
      ],
    },
    {
      label: 'Khách hàng',
      items: [
        { to: '/quan-ly/khach-hang', label: 'Hồ sơ khách hàng', icon: Users },
      ],
    },
    {
      label: 'Lá số & Luận giải',
      items: [
        { to: '/quan-ly/la-so', label: 'Kho lá số', icon: ScrollText },
        { to: '/quan-ly/luan-giai', label: 'Bài luận giải', icon: FileText },
      ],
    },
    {
      label: 'Nội dung chuyên mục',
      items: [
        { to: '/quan-ly/ky-mon', label: 'Chuyên mục Kỳ Môn', icon: Compass },
        { to: '/quan-ly/phat-phap', label: 'Chuyên mục Phật Pháp', icon: BookOpen },
        { to: '/quan-ly/hoc-thuat', label: 'Tử Vi & Khóa học', icon: Database },
      ],
    },
    ...(isLevel1
      ? [{
          label: 'Hệ thống',
          items: [
            { to: '/quan-ly/phan-quyen', label: 'Phân quyền & Kiểm toán', icon: ShieldCheck },
          ],
        }]
      : []),
  ];

  const isFlushPage = pathname.startsWith('/quan-ly/hoi-thoai');

  return (
    <div className="adm-shell">
      {sidebarOpen && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 75, background: 'rgba(24,24,27,0.35)' }}
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside className={`adm-sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <Link to="/quan-ly" className="adm-brand" onClick={() => setSidebarOpen(false)}>
              <img src="/logo.png" alt="TỬ VI HỒNG ÂN" className="adm-brand-logo" />
              <div>
                <div className="adm-brand-name">TỬ VI HỒNG ÂN</div>
                <div className="adm-brand-sub">Không gian quản trị</div>
              </div>
            </Link>
            {sidebarOpen && (
              <button type="button" className="adm-btn adm-btn-icon" onClick={() => setSidebarOpen(false)} aria-label="Đóng menu">
                <X size={16} />
              </button>
            )}
          </div>

          <nav aria-label="Điều hướng quản trị">
            {navGroups.map((group) => (
              <div className="adm-nav-group" key={group.label}>
                <div className="adm-nav-label">{group.label}</div>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      onClick={() => setSidebarOpen(false)}
                      className={({ isActive }) => `adm-nav-item ${isActive ? 'active' : ''}`}
                    >
                      <span className="adm-nav-item-left">
                        <Icon size={16} strokeWidth={1.75} />
                        <span>{item.label}</span>
                      </span>
                      {item.count > 0 && <span className="adm-nav-count">{item.count}</span>}
                    </NavLink>
                  );
                })}
              </div>
            ))}
          </nav>
        </div>

        <div className="adm-sidebar-footer">
          <div className="adm-user-mini">
            <div className="adm-avatar">
              {currentUser?.avatar ? (
                <img src={currentUser.avatar} alt="" />
              ) : (
                String(currentUser?.name || currentUser?.email || 'A').slice(0, 1).toUpperCase()
              )}
            </div>
            <div className="adm-user-meta">
              <strong>{currentUser?.name || 'Quản trị viên'}</strong>
              <span>{getManagementRoleLabel(currentUser) || 'Quản trị'}</span>
            </div>
          </div>
          <Link to="/" className="adm-nav-item">
            <span className="adm-nav-item-left"><ArrowLeft size={15} /><span>Quay lại Website</span></span>
          </Link>
          <button type="button" className="adm-nav-item" onClick={handleLogout} style={{ color: '#b91c1c' }}>
            <span className="adm-nav-item-left"><LogOut size={15} /><span>Đăng xuất</span></span>
          </button>
        </div>
      </aside>

      <div className="adm-main-col">
        <div className="adm-mobile-topbar-only">
          <button
            type="button"
            className="adm-btn adm-btn-icon"
            onClick={() => setSidebarOpen(true)}
            aria-label="Mở menu quản trị"
          >
            <Menu size={16} />
          </button>
        </div>

        <main className={`adm-sheet ${isFlushPage ? 'is-flush' : ''}`}>
          <div key={pathname} className={`adm-route-stage is-${transitionDir}`}>
            <Routes>
              <Route index element={<AdminOverviewView currentUser={currentUser} />} />
              <Route path="hoi-thoai" element={<AdminInboxView onUnreadChange={setUnreadCount} />} />
              <Route path="khach-hang" element={<CustomerDirectoryView currentUser={currentUser} />} />
              <Route path="nguoi-dung" element={<CustomerDirectoryView currentUser={currentUser} />} />
              <Route path="la-so" element={<ChartManagementView currentUser={currentUser} />} />
              <Route path="luan-giai" element={<ReadingEditorWorkspace currentUser={currentUser} />} />
              <Route path="ky-mon" element={<QimenCmsView />} />
              <Route path="phat-phap" element={<BuddhismCmsView />} />
              <Route path="bai-viet" element={<BuddhismCmsView />} />
              <Route path="hoc-thuat" element={<div className="adm-view-scroll"><ArticleManager defaultCategory="Khóa học" /></div>} />
              <Route path="khoa-hoc" element={<div className="adm-view-scroll"><ArticleManager defaultCategory="Khóa học" /></div>} />
              {isLevel1 && <Route path="phan-quyen" element={<SystemGovernanceView />} />}
            </Routes>
          </div>
        </main>
      </div>

      <AdminCommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
    </div>
  );
}
