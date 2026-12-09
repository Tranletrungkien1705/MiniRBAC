import React, { useEffect, useMemo, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useVinaPageExportContext } from '../vinacore-ui';
import { ModalBackdrop } from './BackdropOverlay';

const NAV_GROUPS = [
  {
    label: 'Tầng 1 · Khởi tạo & Đầu vào (Input)',
    items: [
      { to: '/', label: 'Tổng quan An ninh', end: true },
      { to: '/masters/orgs', label: 'Tổ chức & Thuê bao' },
      { to: '/masters/scopes', label: 'Ứng dụng & Cây Phạm vi' },
      { to: '/masters/users', label: 'Danh bạ Nhân sự' },
      { to: '/masters/roles', label: 'Vai trò & Phân cấp' },
      { to: '/masters/permissions', label: 'Quyền & Nhãn PII' }
    ]
  },
  {
    label: 'Tầng 2 · Xử lý Ma trận & JIT (Process)',
    items: [
      { to: '/matrix', label: 'Ma trận Phân quyền & ABAC' },
      { to: '/access-requests', label: 'Yêu cầu Truy cập & Check SoD' },
      { to: '/masters/assignments', label: 'Gán Vai trò & Quyền JIT' },
      { to: '/masters/abac-policies', label: 'Chính sách ABAC' }
    ]
  },
  {
    label: 'Tầng 3 · Phê duyệt, Break-Glass & SoD',
    items: [
      { to: '/break-glass', label: 'Khẩn cấp Break-Glass & 24h' },
      { to: '/sod-detector', label: 'Xung đột SoD & Quyền Ngủ đông' },
      { to: '/masters/sod-rules', label: 'Quy tắc Xung đột SoD' },
      { to: '/recertification', label: 'Rà soát Định kỳ Theo Quý' }
    ]
  },
  {
    label: 'Tầng 4 · Kiểm soát PDP, NĐ 13 & BI',
    items: [
      { to: '/policy-evaluator', label: 'Mô phỏng PDP & Dữ liệu NĐ 13' },
      { to: '/audit-logs', label: 'Nhật ký Bất biến' },
      { to: '/reports', label: 'Zero-Trust & SoD Heatmap BI' }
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

function findActiveGroupLabel(pathname) {
  const g = NAV_GROUPS.find((grp) =>
    grp.items.some((i) => (i.end ? pathname === i.to : pathname === i.to || pathname.startsWith(`${i.to}/`)))
  );
  return g ? g.label : NAV_GROUPS[0].label;
}

export function Layout({
  session,
  orgs,
  currentOrgId,
  onSwitchOrg,
  onLogout,
  onNotify,
  pageTitle,
  ssoAuthority = 'https://minisso.onrender.com',
  children
}) {
  const [navQuery, setNavQuery] = useState('');
  const [exportBusy, setExportBusy] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const pageExport = useVinaPageExportContext();
  const { pathname } = useLocation();
  const [openGroups, setOpenGroups] = useState(() => [findActiveGroupLabel(pathname)]);

  useEffect(() => {
    const label = findActiveGroupLabel(pathname);
    setOpenGroups((prev) => (prev.includes(label) ? prev : [...prev, label]));
  }, [pathname]);

  const toggleGroup = (label) =>
    setOpenGroups((prev) => (prev.includes(label) ? prev.filter((l) => l !== label) : [...prev, label]));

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
          <div className="brand-badge">RB</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="brand-title">MiniRBAC</div>
            <div className="brand-sub">Zero-Trust · SoD · Break-Glass</div>
          </div>
          <button
            type="button"
            className="sidebar-close"
            aria-label="Đóng menu"
            onClick={() => setMobileNavOpen(false)}
          >
            ✕
          </button>
        </div>

        <div className="sidebar-filter">
          <input
            type="text"
            value={navQuery}
            onChange={(e) => setNavQuery(e.target.value)}
            placeholder="Lọc nhanh danh mục..."
          />
        </div>

        {filteredGroups.map((group) => {
          const isOpen = navQuery.trim() !== '' || openGroups.includes(group.label);
          return (
          <div className="nav-group" key={group.label}>
            <button
              type="button"
              className="nav-group-label nav-group-toggle"
              aria-expanded={isOpen}
              onClick={() => toggleGroup(group.label)}
            >
              <span>{group.label}</span>
              <span aria-hidden="true">{isOpen ? '▾' : '▸'}</span>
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
              ☰
            </button>
            <button
              type="button"
              className="sidebar-toggle-btn"
              aria-label="Thu gọn / mở thanh bên"
              title="Thu gọn / mở thanh bên"
              onClick={() => setSidebarCollapsed((v) => !v)}
            >
              {sidebarCollapsed ? '☰' : '⇄'}
            </button>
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
            <button
              type="button"
              className="btn btn-sm"
              title="Thông tin tài khoản MiniSSO"
              onClick={() => setAccountOpen(true)}
            >
              [{tenantTag}] {userLabel}
            </button>
            <button type="button" className="btn btn-sm" onClick={onLogout}>
              Đăng xuất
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
                  Quản lý Đồng thuận NĐ 13/2023 tại MiniSSO →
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
