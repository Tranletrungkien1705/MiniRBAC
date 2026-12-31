import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { apiFetch, setUnauthorizedHandler } from './api';
import { Layout } from './components/Layout';
import { VinaCopilotDrawer, VinaPageExportProvider, VinaRowDetailHost } from './vinacore-ui';
import { AccessRequestsPage } from './pages/AccessRequestsPage';
import { AccessRequestDetailPage } from './pages/AccessRequestDetailPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { BiReportsPage } from './pages/BiReportsPage';
import { BreakGlassPage } from './pages/BreakGlassPage';
import { BreakGlassDetailPage } from './pages/BreakGlassDetailPage';
import { DashboardPage } from './pages/DashboardPage';
import { MasterCrudPage } from './pages/MasterCrudPages';
import { MatrixPage } from './pages/MatrixPage';
import { PolicyEvaluatorPage } from './pages/PolicyEvaluatorPage';
import { RecertificationPage } from './pages/RecertificationPage';
import { RecertificationDetailPage, RoleDetailPage, UserDetailPage } from './pages/RbacDetailPages';
import { SodDetectorPage } from './pages/SodDetectorPage';

const ROUTE_TITLES = {
  '/': 'Tổng quan An ninh Phân quyền',
  '/matrix': 'Bảng Phân quyền theo Vai trò',
  '/access-requests': 'Yêu cầu Truy cập & Cấp quyền Tạm thời',
  '/break-glass': 'Cấp quyền Khẩn cấp',
  '/sod-detector': 'Phát hiện Xung đột Quyền hạn',
  '/policy-evaluator': 'Thử Chính sách Truy cập',
  '/recertification': 'Rà soát Định kỳ Theo Quý',
  '/reports': 'Báo cáo Rủi ro Phân quyền',
  '/audit-logs': 'Nhật ký Kiểm toán (không thể sửa)',
  '/masters/roles': 'Danh mục Vai trò & Phân cấp',
  '/masters/permissions': 'Danh mục Quyền & Phân loại PII',
  '/masters/scopes': 'Danh mục Phạm vi Đơn vị & Kho',
  '/masters/users': 'Danh mục Danh bạ Nhân sự',
  '/masters/assignments': 'Danh mục Gán Vai trò & Quyền Tạm thời',
  '/masters/sod-rules': 'Danh mục Quy tắc Xung đột Quyền hạn',
  '/masters/abac-policies': 'Danh mục Chính sách Truy cập',
  '/masters/orgs': 'Danh mục Tổ chức & Thuê bao'
};

function SsoLoginGate({ ssoError, onLogin }) {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0f172a', padding: 16 }}>
      <div className="card" style={{ maxWidth: 460, width: '100%', padding: 28, textAlign: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, marginBottom: 14 }}>
          <div className="brand-badge">RB</div>
          <div style={{ textAlign: 'left' }}>
            <div style={{ fontSize: 19, fontWeight: 800 }}>MiniRBAC</div>
            <div style={{ fontSize: 12, color: '#64748b' }}>Quản lý Phân quyền An toàn</div>
          </div>
        </div>
        {ssoError && (
          <div className="badge badge-red" style={{ display: 'block', padding: '8px 12px', marginBottom: 14, whiteSpace: 'normal', textAlign: 'left' }}>
            {ssoError}
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <button
            type="button"
            onClick={onLogin}
            className="btn btn-primary"
            style={{ justifyContent: 'center', padding: '11px 16px', fontSize: 14 }}
          >
            Đăng nhập qua MiniSSO
          </button>
        </div>
      </div>
    </div>
  );
}

function AppInner() {
  const location = useLocation();
  const [session, setSession] = useState({ checked: false, authenticated: false });
  const [ssoAuthority, setSsoAuthority] = useState('');
  const [ssoError, setSsoError] = useState(() => {
    if (typeof window === 'undefined') return '';
    const err = new URLSearchParams(window.location.search).get('sso_error');
    return err ? `Đăng nhập MiniSSO không thành công (${err}). Vui lòng thử lại.` : '';
  });
  const [orgs, setOrgs] = useState([]);
  const [currentOrgId, setCurrentOrgId] = useState('');
  const [accessOrgSwitching, setAccessOrgSwitching] = useState(false);
  const accessOrgSwitchRef = useRef(false);
  const accessWritingRef = useRef(false);
  const [accessWriting, setAccessWritingState] = useState(false);
  const isAccessOrgSwitching = useCallback(() => accessOrgSwitchRef.current, []);
  const isAccessWriting = useCallback(() => accessWritingRef.current, []);
  const setAccessWriting = useCallback(value => {
    if (value && (accessWritingRef.current || accessOrgSwitchRef.current)) return false;
    accessWritingRef.current = value;
    setAccessWritingState(value);
    return true;
  }, []);
  const [toast, setToast] = useState(null);

  const notify = useCallback((msg, isError = false) => {
    setToast({ msg, isError });
    setTimeout(() => setToast(null), 3800);
  }, []);

  const loadOrgs = useCallback(async () => {
    try {
      const res = await apiFetch('/api/orgs', window.location.pathname === '/access-requests' ? { cache: 'no-store', _vcRefreshRetried: true } : {});
      setOrgs(res.items || []);
      setCurrentOrgId(res.currentOrgId || '');
    } catch (err) {
      console.warn('[MiniRBAC] Không thể tải danh sách tổ chức:', err?.message || err);
      if (err?.status !== 401) notify('Không thể tải danh sách tổ chức.', true);
    }
  }, [notify]);

  const checkSession = useCallback(async () => {
    try {
      const s = await apiFetch('/api/auth/session');
      setSession({ ...s, checked: true });
      if (s?.ssoAuthority) setSsoAuthority(s.ssoAuthority);
      if (s?.authenticated) await loadOrgs();
    } catch {
      setSession({ authenticated: false, checked: true });
    }
  }, [loadOrgs]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('sso_error')) {
      params.delete('sso_error');
      const next = params.toString();
      window.history.replaceState({}, '', `${window.location.pathname}${next ? `?${next}` : ''}${window.location.hash}`);
    }
    setUnauthorizedHandler(() => {
      setSession({ authenticated: false, checked: true });
    });
    apiFetch('/api/auth/config')
      .then((cfg) => { if (cfg?.ssoAuthority) setSsoAuthority(cfg.ssoAuthority); })
      .catch((err) => { console.warn('[MiniRBAC] Không thể tải cấu hình SSO:', err?.message || err); });
    checkSession();
  }, [checkSession]);

  const switchOrg = async (orgId) => {
    if (accessWritingRef.current) { notify('Đợi thao tác xét quyền kết thúc trước khi đổi tổ chức.', true); return; }
    if (accessOrgSwitchRef.current) return;
    // The JIT list may be entered while the org cookie request is still pending.
    accessOrgSwitchRef.current = true;
    setAccessOrgSwitching(true);
    try {
      await apiFetch(`/api/v1/orgs/${orgId}/switch`, { method: 'POST', ...(location.pathname === '/access-requests' ? { _vcRefreshRetried: true } : {}) });
      setCurrentOrgId(orgId);
      notify('Đã chuyển ngữ cảnh Tổ chức');
      window.location.reload();
    } catch (err) {
      accessOrgSwitchRef.current = false;
      setAccessOrgSwitching(false);
      notify(err.message, true);
    }
  };

  const logout = async () => {
    try {
      const res = await apiFetch('/api/auth/logout', { method: 'POST' });
      if (res?.ssoLogoutUrl) {
        window.location.assign(res.ssoLogoutUrl);
        return;
      }
    } catch (err) {
      console.warn('[MiniRBAC] Lỗi gọi API đăng xuất:', err?.message || err);
      notify('Không thể gọi API đăng xuất máy chủ, đã xóa phiên cục bộ.', true);
    }
    setSession({ authenticated: false, checked: true });
  };

  const startSsoLogin = useCallback(() => {
    const base = session?.ssoLoginUrl || '/api/auth/sso/login';
    const returnTo = encodeURIComponent(window.location.pathname + window.location.search + window.location.hash);
    window.location.assign(`${base}${base.includes('?') ? '&' : '?'}returnTo=${returnTo}`);
  }, [session?.ssoLoginUrl]);

  const ssoRetrying = Boolean(
    ssoError &&
      (() => {
        try {
          return sessionStorage.getItem('vc_sso_retried') !== '1';
        } catch {
          return false;
        }
      })()
  );

  useEffect(() => {
    if (session.authenticated) {
      try { sessionStorage.removeItem('vc_sso_retried'); } catch (err) { console.debug('[MiniRBAC] sessionStorage unavailable:', err?.message || err); }
      return;
    }
    if (!session.checked) return;
    if (!ssoError) {
      startSsoLogin();
      return;
    }
    try {
      if (sessionStorage.getItem('vc_sso_retried') !== '1') {
        const t = setTimeout(() => {
          try { sessionStorage.setItem('vc_sso_retried', '1'); } catch (err) { console.debug('[MiniRBAC] sessionStorage unavailable:', err?.message || err); }
          startSsoLogin();
        }, 1200);
        return () => clearTimeout(t);
      }
    } catch (err) {
      console.warn('[MiniRBAC] SSO retry check failed:', err?.message || err);
    }
  }, [session.checked, session.authenticated, ssoError, startSsoLogin]);

  if (!session.checked || (!session.authenticated && (!ssoError || ssoRetrying))) {
    return (
      <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', background: '#0f172a', color: '#e2e8f0', padding: 16, textAlign: 'center' }}>
        Đang đồng bộ phiên đăng nhập tập trung MiniSSO...
      </div>
    );
  }

  if (!session.authenticated) {
    return <SsoLoginGate ssoError={ssoError} onLogin={startSsoLogin} />;
  }

  const pageTitle = ROUTE_TITLES[location.pathname]
    || (location.pathname.startsWith('/access-requests/') ? `Chi tiết Yêu cầu Truy cập #${decodeURIComponent(location.pathname.slice('/access-requests/'.length))}`
      : location.pathname.startsWith('/break-glass/') ? `Hồ sơ Break-Glass #${decodeURIComponent(location.pathname.slice('/break-glass/'.length))}`
        : location.pathname.startsWith('/masters/roles/') ? `Hồ sơ Vai trò ${decodeURIComponent(location.pathname.slice('/masters/roles/'.length))}`
          : location.pathname.startsWith('/masters/users/') ? `Hồ sơ Nhân sự ${decodeURIComponent(location.pathname.slice('/masters/users/'.length))}`
            : location.pathname.startsWith('/recertification/') ? 'Chi tiết Chiến dịch Rà soát Định kỳ'
              : 'MiniRBAC Governance');

  return (
    <>
      <VinaRowDetailHost />
      <Layout
        session={session}
        orgs={orgs}
        currentOrgId={currentOrgId}
        onSwitchOrg={switchOrg}
        accessOrgSwitching={accessOrgSwitching}
        onLogout={logout}
        onNotify={notify}
        pageTitle={pageTitle}
        ssoAuthority={ssoAuthority}
      >
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/matrix" element={<MatrixPage onNotify={notify} />} />
          <Route path="/access-requests" element={<AccessRequestsPage onNotify={notify} orgId={currentOrgId} orgName={Array.isArray(orgs) ? orgs.find(o=>String(o.id).toLowerCase()===String(currentOrgId).toLowerCase())?.name || '' : ''} orgSwitching={accessOrgSwitching} isOrgSwitching={isAccessOrgSwitching} externalWriting={accessWriting} isExternalWriting={isAccessWriting} onWriting={setAccessWriting} />} />
          <Route path="/access-requests/:id" element={<AccessRequestDetailPage onNotify={notify} />} />
          <Route path="/break-glass" element={<BreakGlassPage onNotify={notify} />} />
          <Route path="/break-glass/:id" element={<BreakGlassDetailPage onNotify={notify} />} />
          <Route path="/sod-detector" element={<SodDetectorPage onNotify={notify} />} />
          <Route path="/policy-evaluator" element={<PolicyEvaluatorPage onNotify={notify} />} />
          <Route path="/recertification" element={<RecertificationPage onNotify={notify} />} />
          <Route path="/recertification/:id" element={<RecertificationDetailPage onNotify={notify} />} />
          <Route path="/reports" element={<BiReportsPage onNotify={notify} />} />
          <Route path="/audit-logs" element={<AuditLogsPage onNotify={notify} />} />

          <Route path="/masters/roles" element={<MasterCrudPage type="roles" onNotify={notify} />} />
          <Route path="/masters/roles/:code" element={<RoleDetailPage onNotify={notify} />} />
          <Route path="/masters/permissions" element={<MasterCrudPage type="permissions" onNotify={notify} />} />
          <Route path="/masters/scopes" element={<MasterCrudPage type="scopes" onNotify={notify} />} />
          <Route path="/masters/users" element={<MasterCrudPage type="users" onNotify={notify} />} />
          <Route path="/masters/users/:userKey" element={<UserDetailPage onNotify={notify} />} />
          <Route path="/masters/assignments" element={<MasterCrudPage type="assignments" onNotify={notify} />} />
          <Route path="/masters/sod-rules" element={<MasterCrudPage type="sodRules" onNotify={notify} />} />
          <Route path="/masters/abac-policies" element={<MasterCrudPage type="abacPolicies" onNotify={notify} />} />
          <Route path="/masters/orgs" element={<MasterCrudPage type="orgs" onNotify={notify} onOrgsChanged={loadOrgs} />} />
        </Routes>
      </Layout>

      <VinaCopilotDrawer
        key={session?.authenticated ? 'auth' : 'guest'}
        botName="RbacGuardCopilot"
        ssoLoginUrl="/api/auth/sso/login"
        roleLabel={session?.roles?.length ? session.roles.join(', ') : 'Security Officer · Kiểm toán · Admin'}
        suggestedPrompts={[
          'Tra cứu quyền hiệu lực của binh.tran@vinacore.vn',
          'Quét xung đột phân tách nhiệm vụ SoD toàn hệ thống',
          'Danh sách phiên khẩn cấp Break-Glass hiện tại',
          'Tạo phiếu yêu cầu JIT cấp vai trò SERVICE_MGR cho khanh.bui@vinacore.vn trong 24 giờ'
        ]}
        welcomeMessage="Xin chào! Tôi là RbacGuardCopilot — tra cứu quyền hiệu lực, quét xung đột SoD, theo dõi Break-Glass và tạo phiếu yêu cầu JIT (luôn có Thẻ Xác Nhận)."
      />

      {toast && (
        <div className={`toast ${toast.isError ? 'error' : ''}`}>
          {toast.msg}
        </div>
      )}
    </>
  );
}

export function App() {
  return (
    <VinaPageExportProvider>
      <BrowserRouter>
        <AppInner />
      </BrowserRouter>
    </VinaPageExportProvider>
  );
}
