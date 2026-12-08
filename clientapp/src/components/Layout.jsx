import React, { useMemo, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { downloadBinary } from '../api';

const NAV_GROUPS = [
  {
    label: 'Điều hành & IGA Workflow',
    items: [
      { to: '/', label: 'Tổng quan An ninh', end: true },
      { to: '/matrix', label: 'Ma trận Phân quyền' },
      { to: '/access-requests', label: 'Yêu cầu Truy cập & JIT' },
      { to: '/break-glass', label: 'Khẩn cấp Break-Glass' },
      { to: '/sod-detector', label: 'Phát hiện Xung đột SoD' },
      { to: '/policy-evaluator', label: 'Mô phỏng ABAC & What-If' },
      { to: '/recertification', label: 'Rà soát Định kỳ Theo Quý' },
      { to: '/reports', label: 'Zero-Trust & SoD Heatmap BI' },
      { to: '/audit-logs', label: 'Nhật ký Bất biến' }
    ]
  },
  {
    label: 'Danh mục Master Data',
    items: [
      { to: '/masters/roles', label: 'Vai trò & Phân cấp' },
      { to: '/masters/permissions', label: 'Quyền & Nhãn PII' },
      { to: '/masters/scopes', label: 'Phạm vi Đơn vị & Kho' },
      { to: '/masters/users', label: 'Danh bạ Nhân sự' },
      { to: '/masters/assignments', label: 'Gán Vai trò & JIT' },
      { to: '/masters/sod-rules', label: 'Quy tắc Xung đột SoD' },
      { to: '/masters/abac-policies', label: 'Chính sách ABAC' },
      { to: '/masters/orgs', label: 'Tổ chức & Thuê bao' }
    ]
  }
];

export function Layout({
  session,
  orgs,
  currentOrgId,
  onSwitchOrg,
  onOpenPrivacy,
  onLogout,
  onNotify,
  pageTitle,
  children
}) {
  const [navQuery, setNavQuery] = useState('');
  const [exportBusy, setExportBusy] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const filteredGroups = useMemo(() => {
    const q = navQuery.trim().toLowerCase();
    if (!q) return NAV_GROUPS;
    return NAV_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter((i) => i.label.toLowerCase().includes(q))
    })).filter((g) => g.items.length > 0);
  }, [navQuery]);

  const handleExport = async (url, filename) => {
    setExportBusy(true);
    try {
      await downloadBinary(url, filename);
      onNotify?.(`Đã xuất file ${filename}`);
    } catch (err) {
      onNotify?.(err.message, true);
    } finally {
      setExportBusy(false);
    }
  };

  return (
    <div className="app-shell">
      {mobileNavOpen && (
        <div
          className="mobile-nav-backdrop"
          aria-hidden="true"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      <aside className={`sidebar${mobileNavOpen ? ' mobile-open' : ''}`} aria-label="Điều hướng chính">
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

        {filteredGroups.map((group) => (
          <div className="nav-group" key={group.label}>
            <div className="nav-group-label">{group.label}</div>
            {group.items.map((item) => (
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
        ))}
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
              className="btn btn-outline-teal"
              disabled={exportBusy}
              onClick={() => handleExport('/api/v1/export/rbac.xlsx', 'minirbac-phan-quyen.xlsx')}
            >
              Xuất Excel (.xlsx)
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={exportBusy}
              onClick={() => handleExport('/api/v1/export/rbac-matrix.pdf', 'minirbac-audit-matrix.pdf')}
            >
              In / Tải PDF
            </button>
            <button type="button" className="btn btn-sm" onClick={onOpenPrivacy}>
              NĐ 13/2023
            </button>
            <span className="badge badge-slate">
              {session?.email || session?.name || 'Admin'}
            </span>
            <button type="button" className="btn btn-sm" onClick={onLogout}>
              Đăng xuất
            </button>
          </div>
        </header>

        <main className="page-content">{children}</main>
      </div>
    </div>
  );
}
