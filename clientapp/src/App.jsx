import React, { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { apiFetch, setUnauthorizedHandler } from './api';
import { Layout } from './components/Layout';
import { VinaAppRail, VinaCopilotDrawer, VinaPageExportProvider } from './vinacore-ui';
import { AccessRequestsPage } from './pages/AccessRequestsPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { BiReportsPage } from './pages/BiReportsPage';
import { BreakGlassPage } from './pages/BreakGlassPage';
import { DashboardPage } from './pages/DashboardPage';
import { MasterCrudPage } from './pages/MasterCrudPages';
import { MatrixPage } from './pages/MatrixPage';
import { PolicyEvaluatorPage } from './pages/PolicyEvaluatorPage';
import { RecertificationPage } from './pages/RecertificationPage';
import { SodDetectorPage } from './pages/SodDetectorPage';

const ROUTE_TITLES = {
  '/': 'Tổng quan An ninh Phân quyền',
  '/matrix': 'Ma trận Phân quyền RBAC',
  '/access-requests': 'Yêu cầu Truy cập & Cấp quyền JIT',
  '/break-glass': 'Nâng quyền Khẩn cấp Break-Glass',
  '/sod-detector': 'Phát hiện Xung đột Quyền (SoD)',
  '/policy-evaluator': 'Mô phỏng Chính sách ABAC & What-If',
  '/recertification': 'Rà soát Định kỳ Theo Quý',
  '/reports': 'Zero-Trust & SoD Risk Heatmap BI',
  '/audit-logs': 'Nhật ký Kiểm toán Bất biến',
  '/masters/roles': 'Master Vai trò & Phân cấp',
  '/masters/permissions': 'Master Quyền & Phân loại PII',
  '/masters/scopes': 'Master Phạm vi Đơn vị & Kho',
  '/masters/users': 'Master Danh bạ Nhân sự',
  '/masters/assignments': 'Master Gán Vai trò & JIT',
  '/masters/sod-rules': 'Master Quy tắc Xung đột SoD',
  '/masters/abac-policies': 'Master Chính sách ABAC',
  '/masters/orgs': 'Master Tổ chức & Thuê bao'
};

function SsoLoginGate({ ssoAuthority, ssoError, onLogin }) {
  const ssoBase = (ssoAuthority || 'https://minisso.onrender.com').replace(/\/$/, '');
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0f172a', padding: 16 }}>
      <div className="card" style={{ maxWidth: 460, width: '100%', padding: 28, textAlign: 'center' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, marginBottom: 14 }}>
          <div className="brand-badge">RB</div>
          <div style={{ textAlign: 'left' }}>
            <div style={{ fontSize: 19, fontWeight: 800 }}>MiniRBAC</div>
            <div style={{ fontSize: 12, color: '#64748b' }}>Quản trị Phân quyền Zero-Trust · SoD · Break-Glass</div>
          </div>
        </div>
        <p style={{ fontSize: 13.5, color: '#475569', lineHeight: 1.5, margin: '8px 0 18px' }}>
          Hệ thống sử dụng <strong>MiniSSO Tập trung</strong> chuẩn OAuth2 / OIDC PKCE để đăng nhập một lần cho toàn bộ hệ sinh thái VinaCore.
        </p>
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
            Đăng nhập tập trung qua MiniSSO
          </button>
          <a
            href={`${ssoBase}/register`}
            className="btn"
            style={{ justifyContent: 'center', padding: '9px 14px', textDecoration: 'none' }}
          >
            Đăng ký tài khoản mới (Lần đầu)
          </a>
          <a
            href="https://vinacore-portal.onrender.com"
            style={{ fontSize: 12.5, color: '#64748b', textDecoration: 'none', marginTop: 6 }}
          >
            ← Quay lại Cổng 39 Ứng dụng VinaCore
          </a>
        </div>
      </div>
    </div>
  );
}

function AppInner() {
  const location = useLocation();
  const [session, setSession] = useState({ checked: false, authenticated: false });
  const [ssoAuthority, setSsoAuthority] = useState('https://minisso.onrender.com');
  const [ssoError, setSsoError] = useState(() => {
    if (typeof window === 'undefined') return '';
    const err = new URLSearchParams(window.location.search).get('sso_error');
    return err ? `Đăng nhập MiniSSO không thành công (${err}). Vui lòng thử lại.` : '';
  });
  const [orgs, setOrgs] = useState([]);
  const [currentOrgId, setCurrentOrgId] = useState('');
  const [toast, setToast] = useState(null);

  const notify = useCallback((msg, isError = false) => {
    setToast({ msg, isError });
    setTimeout(() => setToast(null), 3800);
  }, []);

  const loadOrgs = useCallback(async () => {
    try {
      const res = await apiFetch('/api/orgs');
      setOrgs(res.items || []);
      setCurrentOrgId(res.currentOrgId || '');
    } catch {}
  }, []);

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
      window.history.replaceState({}, '', `${window.location.pathname}${next ? `?${next}` : ''}`);
    }
    setUnauthorizedHandler(() => {
      setSession({ authenticated: false, checked: true });
    });
    apiFetch('/api/auth/config')
      .then((cfg) => { if (cfg?.ssoAuthority) setSsoAuthority(cfg.ssoAuthority); })
      .catch(() => {});
    checkSession();
  }, [checkSession]);

  const switchOrg = async (orgId) => {
    try {
      await apiFetch(`/api/v1/orgs/${orgId}/switch`, { method: 'POST' });
      setCurrentOrgId(orgId);
      notify('Đã chuyển ngữ cảnh Tổ chức');
      window.location.reload();
    } catch (err) {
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
    } catch {}
    setSession({ authenticated: false, checked: true });
  };

  const startSsoLogin = useCallback(() => {
    const base = session?.ssoLoginUrl || '/api/auth/sso/login';
    const returnTo = encodeURIComponent(window.location.pathname + window.location.search);
    window.location.assign(`${base}${base.includes('?') ? '&' : '?'}returnTo=${returnTo}`);
  }, [session?.ssoLoginUrl]);

  useEffect(() => {
    if (session.checked && !session.authenticated && !ssoError) {
      startSsoLogin();
    }
  }, [session.checked, session.authenticated, ssoError, startSsoLogin]);

  if (!session.checked || (!session.authenticated && !ssoError)) {
    return (
      <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', background: '#0f172a', color: '#e2e8f0', padding: 16, textAlign: 'center' }}>
        Đang đồng bộ phiên đăng nhập tập trung MiniSSO...
      </div>
    );
  }

  if (!session.authenticated) {
    return <SsoLoginGate ssoAuthority={ssoAuthority} ssoError={ssoError} onLogin={startSsoLogin} />;
  }

  const pageTitle = ROUTE_TITLES[location.pathname] || 'MiniRBAC Governance';

  return (
    <div style={{ display: 'flex', flexDirection: 'row', width: '100%' }}>
      <VinaAppRail activeKey="SSO" />
      <div style={{ flex: 1, minWidth: 0 }}>
      {(

        <Layout
          session={session}
          orgs={orgs}
          currentOrgId={currentOrgId}
          onSwitchOrg={switchOrg}
          onLogout={logout}
          onNotify={notify}
          pageTitle={pageTitle}
          ssoAuthority={ssoAuthority}
        >
          <Routes>
            <Route path="/" element={<DashboardPage onNotify={notify} />} />
            <Route path="/matrix" element={<MatrixPage onNotify={notify} />} />
            <Route path="/access-requests" element={<AccessRequestsPage onNotify={notify} />} />
            <Route path="/break-glass" element={<BreakGlassPage onNotify={notify} />} />
            <Route path="/sod-detector" element={<SodDetectorPage onNotify={notify} />} />
            <Route path="/policy-evaluator" element={<PolicyEvaluatorPage onNotify={notify} />} />
            <Route path="/recertification" element={<RecertificationPage onNotify={notify} />} />
            <Route path="/reports" element={<BiReportsPage onNotify={notify} />} />
            <Route path="/audit-logs" element={<AuditLogsPage onNotify={notify} />} />

            <Route path="/masters/roles" element={<MasterCrudPage type="roles" onNotify={notify} />} />
            <Route path="/masters/permissions" element={<MasterCrudPage type="permissions" onNotify={notify} />} />
            <Route path="/masters/scopes" element={<MasterCrudPage type="scopes" onNotify={notify} />} />
            <Route path="/masters/users" element={<MasterCrudPage type="users" onNotify={notify} />} />
            <Route path="/masters/assignments" element={<MasterCrudPage type="assignments" onNotify={notify} />} />
            <Route path="/masters/sod-rules" element={<MasterCrudPage type="sodRules" onNotify={notify} />} />
            <Route path="/masters/abac-policies" element={<MasterCrudPage type="abacPolicies" onNotify={notify} />} />
            <Route path="/masters/orgs" element={<MasterCrudPage type="orgs" onNotify={notify} onOrgsChanged={loadOrgs} />} />
          </Routes>
        </Layout>
      )}
      </div>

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
    </div>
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
