import React, { useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom';
import { apiFetch } from './api';
import { Layout } from './components/Layout';
import { submitVinaConsent, VinaConsentCheckbox, VinaCopilotDrawer } from './vinacore-ui';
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

function LoginScreen({ onLoggedIn, onOpenPrivacy }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [consentTier1, setConsentTier1] = useState(true);
  const [consentTier2, setConsentTier2] = useState(true);
  const [consentAttempted, setConsentAttempted] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setConsentAttempted(true);
    if (!consentTier1) {
      setError('Vui lòng tích đồng ý Mức 1 theo NĐ 13/2023/NĐ-CP trước khi tiếp tục.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password })
      });
      submitVinaConsent('', {
        email: email.trim(),
        fullName: email.trim().split('@')[0] || 'MiniRBAC User',
        systemCode: 'MiniRBAC',
        consentProfileAndLogin: consentTier1,
        consentPreferencesAndAiHistory: consentTier2
      }).catch(() => {});
      await onLoggedIn();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0f172a', padding: 16 }}>
      <div className="card" style={{ maxWidth: 460, width: '100%', padding: 26 }}>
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
          <VinaConsentCheckbox
            consentProfileAndLogin={consentTier1}
            consentPreferencesAndAiHistory={consentTier2}
            onChangeTier1={setConsentTier1}
            onChangeTier2={setConsentTier2}
            showError={consentAttempted}
            disabled={busy}
          />
          <button type="submit" className="btn btn-primary" disabled={busy || !consentTier1} style={{ justifyContent: 'center', padding: 10 }}>
            {busy ? 'Đang xác thực SSO...' : 'Đăng nhập'}
          </button>
          <button type="button" className="btn btn-sm" onClick={onOpenPrivacy} style={{ justifyContent: 'center' }}>
            Xác nhận / Xem Đồng thuận NĐ 13/2023
          </button>
        </form>
      </div>
    </div>
  );
}

function PrivacyConsentModal({ session, onClose, onNotify }) {
  const [fullName, setFullName] = useState(session?.name || '');
  const [email, setEmail] = useState(session?.email || '');
  const [tier1, setTier1] = useState(false);
  const [tier2, setTier2] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleSave = async (e) => {
    e.preventDefault();
    setAttempted(true);
    if (!tier1) return;
    setBusy(true);
    try {
      await submitVinaConsent('', {
        email: email.trim(),
        fullName: fullName.trim(),
        role: session?.roles?.[0] || 'SecurityOfficer',
        systemCode: 'MiniRBAC',
        consentProfileAndLogin: tier1,
        consentPreferencesAndAiHistory: tier2
      });
      onNotify?.('Đã lưu xác nhận đồng thuận dữ liệu cá nhân (NĐ 13/2023).');
      onClose();
    } catch (err) {
      onNotify?.(err.message || 'Không thể lưu đồng thuận.', true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="vc-modal-backdrop" onClick={onClose}>
      <div className="vc-modal" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h3 style={{ margin: 0, fontSize: 16 }}>Đồng thuận Dữ liệu Cá nhân (NĐ 13/2023/NĐ-CP)</h3>
          <button type="button" className="btn btn-sm" onClick={onClose}>Đóng</button>
        </div>
        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="form-grid">
            <div className="form-field">
              <label>Họ và tên *</label>
              <input className="input" required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Vũ Hồng Hạnh" />
            </div>
            <div className="form-field">
              <label>Email *</label>
              <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="security@minirbac.vn" />
            </div>
          </div>
          <VinaConsentCheckbox
            consentProfileAndLogin={tier1}
            consentPreferencesAndAiHistory={tier2}
            onChangeTier1={setTier1}
            onChangeTier2={setTier2}
            showError={attempted}
            disabled={busy}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-sm" onClick={onClose}>Đóng</button>
            <button type="submit" className="btn btn-primary" disabled={busy || !tier1}>
              {busy ? 'Đang lưu...' : 'Xác nhận Đồng thuận'}
            </button>
          </div>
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
  const [privacyOpen, setPrivacyOpen] = useState(false);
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

  const pageTitle = ROUTE_TITLES[location.pathname] || 'MiniRBAC Governance';

  return (
    <>
      {!session.authenticated ? (
        <LoginScreen onLoggedIn={checkSession} onOpenPrivacy={() => setPrivacyOpen(true)} />
      ) : (
        <Layout
          session={session}
          orgs={orgs}
          currentOrgId={currentOrgId}
          onSwitchOrg={switchOrg}
          onOpenPrivacy={() => setPrivacyOpen(true)}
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
      )}

      {privacyOpen && (
        <PrivacyConsentModal
          session={session}
          onClose={() => setPrivacyOpen(false)}
          onNotify={notify}
        />
      )}

      <VinaCopilotDrawer
        key={session?.authenticated ? 'auth' : 'guest'}
        botName="RbacGuardCopilot"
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
    <BrowserRouter>
      <AppInner />
    </BrowserRouter>
  );
}
