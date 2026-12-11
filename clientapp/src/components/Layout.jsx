import React, { useMemo, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  useVinaPageExportContext,
  VinaAppSwitcherButton,
  VinaLanguageSwitcher,
  VinaNotifBell
} from '../vinacore-ui';
import { ModalBackdrop } from './BackdropOverlay';

const MenuIcon = () => (
  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <line x1="4" x2="20" y1="12" y2="12" />
    <line x1="4" x2="20" y1="6" y2="6" />
    <line x1="4" x2="20" y1="18" y2="18" />
  </svg>
);

const PanelLeftCloseIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect width="18" height="18" x="3" y="3" rx="2" />
    <path d="M9 3v18" />
    <path d="m16 15-3-3 3-3" />
  </svg>
);

const PanelLeftOpenIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect width="18" height="18" x="3" y="3" rx="2" />
    <path d="M9 3v18" />
    <path d="m14 9 3 3-3 3" />
  </svg>
);

const CloseIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M18 6 6 18" />
    <path d="m6 6 12 12" />
  </svg>
);

const ChevronDownIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m6 9 6 6 6-6" />
  </svg>
);

const ChevronRightIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m9 18 6-6-6-6" />
  </svg>
);

const ShieldCheckIcon = () => (
  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
    <path d="m9 12 2 2 4-4" />
  </svg>
);

const LogOutIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <polyline points="16 17 21 12 16 7" />
    <line x1="21" x2="9" y1="12" y2="12" />
  </svg>
);

const NAV_GROUPS = [
  {
    label: 'Thiết lập ban đầu',
    items: [
      { to: '/', label: 'Tổng quan An ninh', end: true },
      { to: '/masters/orgs', label: 'Tổ chức & Thuê bao' },
      { to: '/masters/scopes', label: 'Ứng dụng & Cây Phạm vi' },
      { to: '/masters/users', label: 'Danh bạ Nhân sự' },
      { to: '/masters/roles', label: 'Vai trò & Phân cấp' },
      { to: '/masters/permissions', label: 'Quyền & Dữ liệu nhạy cảm' }
    ]
  },
  {
    label: 'Phân quyền & Cấp quyền',
    items: [
      { to: '/matrix', label: 'Bảng Phân quyền' },
      { to: '/access-requests', label: 'Yêu cầu Truy cập' },
      { to: '/masters/assignments', label: 'Gán Vai trò & Quyền Tạm thời' },
      { to: '/masters/abac-policies', label: 'Chính sách Truy cập' }
    ]
  },
  {
    label: 'Phê duyệt & Xung đột quyền',
    items: [
      { to: '/break-glass', label: 'Cấp quyền Khẩn cấp (24 giờ)' },
      { to: '/sod-detector', label: 'Xung đột & Quyền lâu không dùng' },
      { to: '/masters/sod-rules', label: 'Quy tắc Xung đột Quyền hạn' },
      { to: '/recertification', label: 'Rà soát Định kỳ Theo Quý' }
    ]
  },
  {
    label: 'Kiểm soát & Báo cáo',
    items: [
      { to: '/policy-evaluator', label: 'Thử Chính sách & Dữ liệu cá nhân' },
      { to: '/audit-logs', label: 'Nhật ký Kiểm toán' },
      { to: '/reports', label: 'Báo cáo Rủi ro Phân quyền' }
    ]
  }
];

// Only tabular / report / voucher screens may show page-level export buttons.
const EXPORT_ROUTE_PREFIXES = [
  '/masters/',
  '/matrix',
  '/access-requests',
  '/break-glass',
  '/sod-detector',
  '/recertification',
  '/reports',
  '/audit-logs'
];

export function Layout({
  session,
  orgs,
  currentOrgId,
  onSwitchOrg,
  onLogout,
  onNotify,
  pageTitle,
  ssoAuthority = '',
  children
}) {
  const [navQuery, setNavQuery] = useState('');
  const [exportBusy, setExportBusy] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const pageExport = useVinaPageExportContext();
  const { pathname } = useLocation();
  const [openGroups, setOpenGroups] = useState({});

  const toggleGroup = (label) =>
    setOpenGroups((prev) => ({ ...prev, [label]: !prev[label] }));

  const exportAllowed = EXPORT_ROUTE_PREFIXES.some((p) => pathname === p || pathname.startsWith(p));
  const canExcel = exportAllowed && !!pageExport?.onExportExcel;
  const canPdf = exportAllowed && !!pageExport?.onExportPdf;

  const filteredGroups = useMemo(() => {
    const q = navQuery.trim().toLowerCase();
    if (!q) return NAV_GROUPS;
    return NAV_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter((i) => i.label.toLowerCase().includes(q))
    })).filter((g) => g.items.length > 0);
  }, [navQuery]);

  const handleExport = async (kind) => {
    const handler = kind === 'xlsx' ? pageExport?.onExportExcel : pageExport?.onExportPdf;
    if (!handler) {
      onNotify?.('Màn hình hiện tại chưa có dữ liệu để xuất.', true);
      return;
    }
    setExportBusy(true);
    try {
      await handler();
      onNotify?.(
        kind === 'xlsx'
          ? `Đã xuất Excel: ${pageExport?.title || pageTitle}`
          : `Đã xuất PDF: ${pageExport?.title || pageTitle}`
      );
    } catch (err) {
      onNotify?.(err.message, true);
    } finally {
      setExportBusy(false);
    }
  };

  const tenantTag = session?.tenant || 'vinacore-fleet';
  const userLabel = session?.name || session?.email || 'Admin';

  return (
    <div className={`app-shell${sidebarCollapsed ? ' sidebar-collapsed' : ''}`}>
      {mobileNavOpen && (
        <div
          className="mobile-nav-backdrop"
          aria-hidden="true"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      <aside
        className={`sidebar${mobileNavOpen ? ' mobile-open' : ''}${sidebarCollapsed ? ' collapsed' : ''}`}
        aria-label="Điều hướng chính"
      >
        <div className="brand">
          <div className="brand-badge"><ShieldCheckIcon /></div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="brand-title">MiniRBAC</div>
            <div className="brand-sub">Quản lý Phân quyền</div>
          </div>
          <button
            type="button"
            className="sidebar-close"
            aria-label="Đóng menu"
            onClick={() => setMobileNavOpen(false)}
          >
            <CloseIcon />
          </button>
        </div>

        <div className="sidebar-filter">
          <input
            type="text"
            value={navQuery}
            onChange={(e) => setNavQuery(e.target.value)}
            placeholder="Lọc nhanh danh mục..."
            aria-label="Lọc nhanh danh mục..."
          />
        </div>

        <nav className="sidebar-nav">
          {filteredGroups.map((group) => {
            const isOpen = navQuery.trim() !== '' || Boolean(openGroups[group.label]);
            return (
              <div className="nav-group" key={group.label}>
                <button
                  type="button"
                  className="nav-group-label nav-group-toggle"
                  aria-expanded={isOpen}
                  onClick={() => toggleGroup(group.label)}
                >
                  <span>{group.label}</span>
                  <span className="nav-group-chev" aria-hidden="true">
                    {isOpen ? <ChevronDownIcon /> : <ChevronRightIcon />}
                  </span>
                </button>
                {isOpen && group.items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setMobileNavOpen(false)}
                    className={({ isActive }) => `nav-item${isActive ? ' active' : ''}`}
                  >
                    <span>{item.label}</span>
                  </NavLink>
                ))}
              </div>
            );
          })}
        </nav>
      </aside>

      <div className="main-col">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="vc-hamburger-btn"
              aria-label="Mở menu"
              aria-expanded={mobileNavOpen}
              onClick={() => setMobileNavOpen((v) => !v)}
            >
              <MenuIcon />
            </button>
            <button
              type="button"
              className="sidebar-toggle-btn"
              aria-label="Thu gọn / mở thanh bên"
              title="Thu gọn / mở thanh bên"
              onClick={() => setSidebarCollapsed((v) => !v)}
            >
              {sidebarCollapsed ? <PanelLeftOpenIcon /> : <PanelLeftCloseIcon />}
            </button>
            <VinaAppSwitcherButton />
            <h1 className="topbar-title">{pageTitle}</h1>
            {orgs?.length > 0 && (
              <select
                className="select topbar-org-select"
                aria-label="Chọn tổ chức"
                value={currentOrgId || ''}
                onChange={(e) => onSwitchOrg?.(e.target.value)}
              >
                {orgs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({o.orgCode || 'TENANT'})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="topbar-actions">
            <VinaNotifBell />
            <VinaLanguageSwitcher />
            <button
              type="button"
              className="btn btn-sm topbar-user-btn"
              title="Thông tin tài khoản MiniSSO"
              onClick={() => setAccountOpen(true)}
            >
              [{tenantTag}] {userLabel}
            </button>
            <button type="button" className="btn btn-sm" onClick={onLogout}>
              <LogOutIcon />
              <span>Đăng xuất</span>
            </button>
          </div>
        </header>

        <main className="page-content">
          {(canExcel || canPdf) && (
            <div className="page-subbar">
              {canExcel && (
                <button
                  type="button"
                  className="btn btn-outline-teal"
                  disabled={exportBusy}
                  title={pageExport?.title ? `Xuất Excel màn hình: ${pageExport.title}` : 'Xuất Excel (.xlsx)'}
                  onClick={() => handleExport('xlsx')}
                >
                  Xuất Excel (.xlsx)
                </button>
              )}
              {canPdf && (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={exportBusy}
                  title={pageExport?.title ? `Xuất PDF màn hình: ${pageExport.title}` : 'In / Tải PDF'}
                  onClick={() => handleExport('pdf')}
                >
                  In / Tải PDF
                </button>
              )}
            </div>
          )}
          {children}
        </main>
      </div>

      {accountOpen && (
        <ModalBackdrop
          className="modal-backdrop"
          onClose={() => setAccountOpen(false)}
          label="Tài khoản MiniSSO"
        >
          <div className="modal-card" style={{ maxWidth: 460 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0, fontSize: 16 }}>Thông tin Phiên MiniSSO</h3>
              <button type="button" className="btn btn-sm" onClick={() => setAccountOpen(false)}>✕</button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13 }}>
              <div><strong>Người dùng:</strong> {session?.name || session?.email || '—'}</div>
              <div><strong>Email:</strong> {session?.email || '—'}</div>
              <div><strong>Tenant:</strong> <span className="badge badge-teal">{tenantTag}</span></div>
              <div><strong>Vai trò:</strong> {(session?.roles || []).join(', ') || 'User'}</div>
              <div style={{ marginTop: 8, paddingTop: 12, borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <a
                  href={`${ssoAuthority.replace(/\/$/, '')}/privacy-consent`}
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: 'var(--teal)', fontWeight: 600, fontSize: 12.5, textDecoration: 'none' }}
                >
                  Quản lý Đồng ý Dữ liệu cá nhân tại MiniSSO →
                </a>
                <button type="button" className="btn btn-sm" onClick={() => setAccountOpen(false)}>Đóng</button>
              </div>
            </div>
          </div>
        </ModalBackdrop>
      )}
    </div>
  );
}
