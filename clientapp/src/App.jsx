import React, { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { apiFetch } from './api';
import { Layout } from './components/Layout';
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

function LoginScreen({ onLoggedIn }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password })
      });
      await onLoggedIn();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0f172a', padding: 16 }}>
      <div className="card" style={{ maxWidth: 420, width: '100%', padding: 26 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <div className="brand-badge">RB</div>
          <div>
            <div style={{ fontSize: 18, fontWeight: 800 }}>MiniRBAC</div>
            <div style={{ fontSize: 12, color: '#64748b' }}>Đăng nhập Hệ thống Quản trị Phân quyền Tập trung</div>
          </div>
        </div>
        {error && <div className="badge badge-red" style={{ display: 'block', padding: 8, marginBottom: 12 }}>{error}</div>}
        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="form-field">
            <label>Email tài khoản SSO</label>
            <input type="email" className="input" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@minisso.dev" />
          </div>
          <div className="form-field">
            <label>Mật khẩu</label>
            <input type="password" className="input" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
          </div>
          <button type="submit" className="btn btn-primary" disabled={busy} style={{ justifyContent: 'center', padding: 10 }}>
            {busy ? 'Đang xác thực SSO...' : 'Đăng nhập'}
          </button>
        </form>
      </div>
    </div>
  );
}

function AppInner() {
  const location = useLocation();
  const [session, setSession] = useState(null);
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
      setSession(s);
      if (s.authenticated) await loadOrgs();
    } catch {
      setSession({ authenticated: false });
    }
  }, [loadOrgs]);

  useEffect(() => {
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
    await apiFetch('/api/auth/logout', { method: 'POST' });
    setSession({ authenticated: false });
  };

  if (session === null) {
    return <div style={{ padding: 40, textAlign: 'center' }}>Đang khởi tạo MiniRBAC React SPA...</div>;
  }

  if (!session.authenticated) {
    return <LoginScreen onLoggedIn={checkSession} />;
  }

  const pageTitle = ROUTE_TITLES[location.pathname] || 'MiniRBAC Governance';

  return (
    <>
      <Layout
        session={session}
        orgs={orgs}
        currentOrgId={currentOrgId}
        onSwitchOrg={switchOrg}
        onLogout={logout}
        onNotify={notify}
        pageTitle={pageTitle}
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
    <BrowserRouter>
      <AppInner />
    </BrowserRouter>
  );
}
