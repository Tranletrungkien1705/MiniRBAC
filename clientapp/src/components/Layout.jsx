import React, { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  useVinaPageExportContext,
  VinaLanguageSwitcher,
  VinaNotifBell,
  VinaSkyTopbar
} from '../vinacore-ui';
import { ModalBackdrop } from './BackdropOverlay';
import { SCREEN_KEY as ACCESS_REQUESTS_SCREEN_KEY } from '../pages/accessRequestModel.mjs';

const ShieldCheckIcon = () => (
  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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
    id: 'setup',
    label: 'Thiết lập ban đầu',
    items: [
      { id: 'overview', to: '/', label: 'Tổng quan An ninh', end: true },
      { id: 'orgs', to: '/masters/orgs', label: 'Tổ chức & Thuê bao' },
      { id: 'scopes', to: '/masters/scopes', label: 'Ứng dụng & Cây Phạm vi' },
      { id: 'users', to: '/masters/users', label: 'Danh bạ Nhân sự' },
      { id: 'roles', to: '/masters/roles', label: 'Vai trò & Phân cấp' },
      { id: 'permissions', to: '/masters/permissions', label: 'Quyền & Dữ liệu nhạy cảm' }
    ]
  },
  {
    id: 'grants',
    label: 'Phân quyền & Cấp quyền',
    items: [
      { id: 'matrix', to: '/matrix', label: 'Bảng Phân quyền' },
      { id: 'access-requests', to: '/access-requests', label: 'Yêu cầu Truy cập' },
      { id: 'assignments', to: '/masters/assignments', label: 'Gán Vai trò & Quyền Tạm thời' },
      { id: 'abac-policies', to: '/masters/abac-policies', label: 'Chính sách Truy cập' }
    ]
  },
  {
    id: 'governance',
    label: 'Phê duyệt & Xung đột quyền',
    items: [
      { id: 'break-glass', to: '/break-glass', label: 'Cấp quyền Khẩn cấp (24 giờ)' },
      { id: 'sod-detector', to: '/sod-detector', label: 'Xung đột & Quyền lâu không dùng' },
      { id: 'sod-rules', to: '/masters/sod-rules', label: 'Quy tắc Xung đột Quyền hạn' },
      { id: 'recertification', to: '/recertification', label: 'Rà soát Định kỳ Theo Quý' }
    ]
  },
  {
    id: 'audit',
    label: 'Kiểm soát & Báo cáo',
    items: [
      { id: 'policy-evaluator', to: '/policy-evaluator', label: 'Thử Chính sách & Dữ liệu cá nhân' },
      { id: 'audit-logs', to: '/audit-logs', label: 'Nhật ký Kiểm toán' },
      { id: 'reports', to: '/reports', label: 'Báo cáo Rủi ro Phân quyền' }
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
  accessOrgSwitching = false,
  onLogout,
  onNotify,
  pageTitle,
  ssoAuthority = '',
  children
}) {
  const [exportBusy, setExportBusy] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const pageExportContext = useVinaPageExportContext();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const accessWorkspace = pathname === '/access-requests';
  const pageExport = accessWorkspace ? pageExportContext.exportConfig : pageExportContext;
  const legacyExportRoute = EXPORT_ROUTE_PREFIXES.some((p) => pathname === p || pathname.startsWith(p));
  // Opt-in owner matching for the new JIT list, without changing other route owners.
  const exportAllowed = accessWorkspace
    ? !accessOrgSwitching && pageExport?.screenKey === ACCESS_REQUESTS_SCREEN_KEY
    : legacyExportRoute && pageExport?.screenKey !== ACCESS_REQUESTS_SCREEN_KEY;
  const canExcel = exportAllowed && !!pageExport?.onExportExcel;
  const canPdf = exportAllowed && !!pageExport?.onExportPdf;

  const topbarGroups = useMemo(() => NAV_GROUPS, []);

  const handleExport = async (kind) => {
    const handler = kind === 'xlsx' ? pageExport?.onExportExcel : pageExport?.onExportPdf;
    if (!handler) {
      onNotify?.('Màn hình hiện tại chưa có dữ liệu để xuất.', true);
      return;
    }
    setExportBusy(true);
    try {
      const task = handler();
      if (accessWorkspace && (!task || typeof task.then !== 'function')) throw new Error('Phạm vi xuất đã thay đổi; không có tác vụ xuất hiện tại.');
      await task;
      if (accessWorkspace && window.location.pathname !== '/access-requests') return;
      onNotify?.(
        kind === 'xlsx'
          ? `Đã xuất Excel: ${pageExport?.title || pageTitle}`
          : `Đã xuất PDF: ${pageExport?.title || pageTitle}`
      );
    } catch (err) {
      if (!accessWorkspace || window.location.pathname === '/access-requests') onNotify?.(err.message, true);
    } finally {
      setExportBusy(false);
    }
  };

  const tenantTag = session?.tenant || 'vinacore-fleet';
  const userLabel = session?.name || session?.email || 'Admin';

  return (
    <div className="vsky-shell">
      <VinaSkyTopbar
        brandName="MiniRBAC"
        brandMark="RB"
        brandIcon={<ShieldCheckIcon />}
        onBrandClick={() => navigate('/')}
        groups={topbarGroups}
        activePath={pathname}
        onNavigate={(item) => item?.to && navigate(item.to)}
        showAppSwitcher={true}
        rightSlot={(
          <>
            {orgs?.length > 0 && (
              <select
                className="select topbar-org-select"
                aria-label="Chọn tổ chức"
                value={accessWorkspace ? (currentOrgId || '') : (currentOrgId || orgs[0]?.id || '')}
                disabled={accessWorkspace && accessOrgSwitching}
                onChange={(e) => onSwitchOrg?.(e.target.value)}
              >
                {accessWorkspace && !currentOrgId && <option value="">Chưa xác định tổ chức</option>}
                {orgs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({o.orgCode || 'TENANT'})
                  </option>
                ))}
                {currentOrgId && !orgs.some((o) => String(o.id) === String(currentOrgId)) && (
                  <option value={currentOrgId}>Tổ chức hiện tại</option>
                )}
              </select>
            )}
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
              <span className="rb-hide-xs">Đăng xuất</span>
            </button>
          </>
        )}
      />

      <main className="vsky-main" data-workspace-v2={accessWorkspace ? 'access-requests' : undefined}>
        <div className="page-subbar no-print">
          {accessWorkspace ? <span className="ar-context">MiniRBAC / Xét quyền truy cập</span> : <h1 className="topbar-title">{pageTitle}</h1>}
          {(canExcel || canPdf) && (
            <div className="page-subbar-actions">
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
        </div>
        {children}
      </main>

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
