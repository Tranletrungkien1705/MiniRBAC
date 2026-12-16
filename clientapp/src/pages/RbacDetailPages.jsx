import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiFetch, downloadBinary, exportTablePdf, exportTableXlsx, slugifyFileName } from '../api';
import { useVinaPageExport } from '../vinacore-ui';

function riskBadgeClass(val) {
  const s = String(val || '').toUpperCase();
  if (['CRITICAL', 'DENY', 'OFFBOARDED', 'SUSPENDED', 'REVOKED', 'EXPIRED', 'SENSITIVE_PII', 'FINANCIAL_CRITICAL', 'HARD_BLOCK', 'REJECTED'].includes(s)) {
    return 'badge-red';
  }
  if (['HIGH', 'BASIC_PII', 'TRIAL', 'ON_LEAVE', 'PENDING', 'IN_PROGRESS', 'REQUIRE_MITIGATION', 'ESCALATE'].includes(s)) {
    return 'badge-amber';
  }
  if (['ACTIVE', 'ALLOW', 'LOW', 'APPROVED', 'CERTIFY', 'COMPLETED', 'PASS'].includes(s)) {
    return 'badge-green';
  }
  return 'badge-blue';
}

function fmtMoney(v) {
  if (v === null || v === undefined || v === '') return 'Không giới hạn';
  return `${Number(v).toLocaleString('vi-VN')} ₫`;
}

function fmtDate(v) {
  return v ? new Date(v).toLocaleString('vi-VN') : '—';
}

function TabStrip({ tabs, active, onChange }) {
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', borderBottom: '1px solid #e2e8f0', paddingBottom: 10, marginBottom: 16 }}>
      {tabs.map((t) => (
        <button
          key={t.key}
          type="button"
          className={`btn btn-sm ${active === t.key ? 'btn-primary' : ''}`}
          onClick={() => onChange(t.key)}
        >
          <span>{t.label}</span>
          {t.count !== undefined && t.count !== null ? (
            <span
              style={{
                fontSize: 11,
                padding: '1px 6px',
                borderRadius: 99,
                background: active === t.key ? 'rgba(255,255,255,0.22)' : '#f1f5f9',
                color: active === t.key ? '#fff' : '#334155'
              }}
            >
              {t.count}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

// ============================================================================
// 1. ROLE DETAIL PAGE (/masters/roles/:code) — 5 TABS
// ============================================================================
export function RoleDetailPage({ onNotify }) {
  const { code } = useParams();
  const roleCode = decodeURIComponent(code || '').toUpperCase();
  const navigate = useNavigate();

  const [tab, setTab] = useState('attributes');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [role, setRole] = useState(null);
  const [form, setForm] = useState(null);
  const [allRoles, setAllRoles] = useState([]);
  const [matrix, setMatrix] = useState({ permissions: [], grants: [] });
  const [assignments, setAssignments] = useState([]);
  const [sodRules, setSodRules] = useState([]);
  const [sodViolations, setSodViolations] = useState([]);
  const [audits, setAudits] = useState([]);

  // Filters & inline actions
  const [permQuery, setPermQuery] = useState('');
  const [permModule, setPermModule] = useState('');
  const [permPii, setPermPii] = useState('');
  const [assignForm, setAssignForm] = useState({ userKey: '', scopeUnitCode: '', durationHours: '', reason: '' });

  const loadAll = useCallback(async () => {
    if (!roleCode) return;
    setLoading(true);
    try {
      const [detailRes, matrixRes, rolesRes, assignRes, sodRulesRes, sodScanRes, auditRes] = await Promise.all([
        apiFetch(`/api/roles/${encodeURIComponent(roleCode)}`),
        apiFetch('/api/matrix'),
        apiFetch('/api/v1/roles?page=1&pageSize=100'),
        apiFetch(`/api/v1/assignments?roleCode=${encodeURIComponent(roleCode)}&page=1&pageSize=100`),
        apiFetch('/api/v1/sod-rules?page=1&pageSize=100'),
        apiFetch('/api/v1/sod-violations/scan'),
        apiFetch(`/api/v1/audit-logs?q=${encodeURIComponent(roleCode)}&page=1&pageSize=50`)
      ]);
      setRole(detailRes);
      setForm({
        code: detailRes.code || roleCode,
        name: detailRes.name || '',
        roleType: detailRes.roleType || 'BUSINESS',
        parentRoleCode: detailRes.parentRoleCode || '',
        riskLevel: detailRes.riskLevel || 'MEDIUM',
        maxApprovalAmountVnd: detailRes.maxApprovalAmountVnd ?? '',
        maxJitHours: detailRes.maxJitHours ?? 72,
        ownerUserKey: detailRes.ownerUserKey || '',
        description: detailRes.description || '',
        allowBreakGlass: Boolean(detailRes.allowBreakGlass),
        isActive: detailRes.isActive !== false
      });
      setMatrix(matrixRes || { permissions: [], grants: [] });
      setAllRoles(rolesRes?.items || []);
      setAssignments(assignRes?.items || []);
      setSodRules(sodRulesRes?.items || []);
      setSodViolations(sodScanRes?.items || sodScanRes?.violations || []);
      setAudits(auditRes?.items || []);
    } catch (err) {
      onNotify?.(err.message || 'Không tải được hồ sơ vai trò.', true);
    } finally {
      setLoading(false);
    }
  }, [roleCode, onNotify]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const directGrantSet = useMemo(() => {
    const s = new Set();
    for (const g of matrix.grants || []) {
      if (String(g.roleCode).toUpperCase() === roleCode) {
        s.add(String(g.permissionCode).toUpperCase());
      }
    }
    return s;
  }, [matrix.grants, roleCode]);

  const ancestorCodes = useMemo(() => {
    const chain = [];
    const visited = new Set([roleCode]);
    let cur = allRoles.find((r) => String(r.code).toUpperCase() === roleCode)?.parentRoleCode;
    while (cur) {
      const upper = String(cur).toUpperCase();
      if (visited.has(upper)) break;
      visited.add(upper);
      chain.push(upper);
      cur = allRoles.find((r) => String(r.code).toUpperCase() === upper)?.parentRoleCode;
    }
    return chain;
  }, [allRoles, roleCode]);

  const childRoles = useMemo(
    () => allRoles.filter((r) => String(r.parentRoleCode || '').toUpperCase() === roleCode),
    [allRoles, roleCode]
  );

  const inheritedGrantSet = useMemo(() => {
    const s = new Set();
    const anc = new Set(ancestorCodes);
    for (const g of matrix.grants || []) {
      if (anc.has(String(g.roleCode).toUpperCase())) {
        s.add(String(g.permissionCode).toUpperCase());
      }
    }
    return s;
  }, [matrix.grants, ancestorCodes]);

  const modules = useMemo(() => {
    const set = new Set((matrix.permissions || []).map((p) => p.module || 'General'));
    return Array.from(set).sort();
  }, [matrix.permissions]);

  const filteredPermissions = useMemo(() => {
    const q = permQuery.trim().toLowerCase();
    return (matrix.permissions || []).filter((p) => {
      if (permModule && (p.module || 'General') !== permModule) return false;
      if (permPii && String(p.dataClassification || '') !== permPii) return false;
      if (q && !`${p.code} ${p.name} ${p.module}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [matrix.permissions, permModule, permPii, permQuery]);

  const roleSodRules = useMemo(() => {
    const effPerms = new Set([...directGrantSet, ...inheritedGrantSet]);
    return sodRules.filter((r) => {
      const l = String(r.leftCode || '').toUpperCase();
      const rt = String(r.rightCode || '').toUpperCase();
      if (r.conflictType === 'ROLE_PAIR') return l === roleCode || rt === roleCode;
      return effPerms.has(l) || effPerms.has(rt);
    });
  }, [sodRules, directGrantSet, inheritedGrantSet, roleCode]);

  const roleSodViolations = useMemo(() => {
    return sodViolations.filter((v) => {
      const str = JSON.stringify(v).toUpperCase();
      return str.includes(roleCode);
    });
  }, [sodViolations, roleCode]);

  useVinaPageExport({
    title: `Hồ sơ Vai trò ${roleCode}`,
    onExportExcel: () => exportTableXlsx(
      `Ma trận Quyền Vai trò ${roleCode}`,
      `Role_${roleCode}`,
      ['Mã quyền', 'Tên quyền', 'Phân hệ', 'Phân loại PII', 'Điểm rủi ro', 'Trạng thái cấp'],
      (matrix.permissions || []).filter((p) => directGrantSet.has(p.code.toUpperCase()) || inheritedGrantSet.has(p.code.toUpperCase())).map((p) => [
        p.code,
        p.name,
        p.module || 'General',
        p.dataClassification || 'INTERNAL',
        String(p.riskScore ?? 0),
        directGrantSet.has(p.code.toUpperCase()) ? 'Cấp trực tiếp' : 'Kế thừa từ cha'
      ]),
      slugifyFileName(`role-${roleCode}`),
      `${role?.name || roleCode} · Rủi ro: ${role?.riskLevel || 'MEDIUM'}`
    ),
    onExportPdf: () => exportTablePdf(
      `HỒ SƠ VAI TRÒ & MA TRẬN QUYỀN — ${roleCode}`,
      `${role?.name || roleCode} · Hạn mức: ${fmtMoney(role?.maxApprovalAmountVnd)} · ${assignments.length} nhân sự`,
      ['Mã quyền', 'Mô tả', 'Phân hệ', 'PII', 'Nguồn cấp'],
      (matrix.permissions || []).filter((p) => directGrantSet.has(p.code.toUpperCase()) || inheritedGrantSet.has(p.code.toUpperCase())).map((p) => [
        p.code,
        p.name,
        p.module || 'General',
        p.dataClassification || 'INTERNAL',
        directGrantSet.has(p.code.toUpperCase()) ? 'Trực tiếp' : 'Kế thừa'
      ]),
      true,
      slugifyFileName(`role-${roleCode}`)
    )
  }, [roleCode, role, matrix.permissions, directGrantSet, inheritedGrantSet, assignments.length]);

  const saveAttributes = async (e) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    try {
      const payload = {
        ...form,
        maxApprovalAmountVnd: form.maxApprovalAmountVnd === '' || form.maxApprovalAmountVnd === null ? null : Number(form.maxApprovalAmountVnd),
        maxJitHours: form.maxJitHours === '' || form.maxJitHours === null ? 72 : Number(form.maxJitHours),
        parentRoleCode: form.parentRoleCode.trim() || null
      };
      await apiFetch(`/api/v1/roles/${encodeURIComponent(roleCode)}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
      onNotify?.(`Đã lưu cập nhật vai trò ${roleCode}`);
      await loadAll();
    } catch (err) {
      onNotify?.(err.message, true);
    } finally {
      setSaving(false);
    }
  };

  const togglePermission = async (permCode, currentlyDirect) => {
    try {
      const ep = currentlyDirect ? 'revoke' : 'grant';
      await apiFetch(`/api/roles/${encodeURIComponent(roleCode)}/${ep}`, {
        method: 'POST',
        body: JSON.stringify({ permissionCode: permCode })
      });
      onNotify?.(currentlyDirect ? `Đã gỡ quyền ${permCode} khỏi ${roleCode}` : `Đã cấp quyền ${permCode} cho ${roleCode}`);
      await loadAll();
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  const handleAssignUser = async (e) => {
    e.preventDefault();
    if (!assignForm.userKey.trim()) return;
    try {
      const res = await apiFetch(`/api/users/${encodeURIComponent(assignForm.userKey.trim())}/assign`, {
        method: 'POST',
        body: JSON.stringify({
          roleCode,
          scopeUnitCode: assignForm.scopeUnitCode.trim() || null,
          durationHours: assignForm.durationHours ? Number(assignForm.durationHours) : null,
          reason: assignForm.reason.trim() || 'Gán từ trang chi tiết vai trò'
        })
      });
      if (res?.sodConflicts?.length > 0) {
        onNotify?.(`Đã gán ${assignForm.userKey}, phát hiện ${res.sodConflicts.length} cảnh báo SoD!`);
      } else {
        onNotify?.(`Đã gán vai trò ${roleCode} cho ${assignForm.userKey}`);
      }
      setAssignForm({ userKey: '', scopeUnitCode: '', durationHours: '', reason: '' });
      await loadAll();
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  const handleUnassign = async (userKey) => {
    if (!window.confirm(`Thu hồi vai trò ${roleCode} khỏi ${userKey}?`)) return;
    try {
      await apiFetch(`/api/users/${encodeURIComponent(userKey)}/unassign`, {
        method: 'POST',
        body: JSON.stringify({ roleCode })
      });
      onNotify?.(`Đã thu hồi ${roleCode} khỏi ${userKey}`);
      await loadAll();
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  const handleDeleteRole = async () => {
    if (!window.confirm(`Xác nhận xóa vĩnh viễn vai trò '${roleCode}'?`)) return;
    try {
      await apiFetch(`/api/v1/roles/${encodeURIComponent(roleCode)}`, { method: 'DELETE' });
      onNotify?.(`Đã xóa vai trò ${roleCode}`);
      navigate('/masters/roles');
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  if (loading && !role) {
    return <div className="card">Đang tải hồ sơ vai trò {roleCode}...</div>;
  }

  if (!role) {
    return (
      <div className="card">
        <h2 className="card-title">Không tìm thấy vai trò "{roleCode}"</h2>
        <p style={{ color: '#64748b' }}>Vai trò có thể đã bị xóa hoặc không thuộc tổ chức hiện tại.</p>
        <button type="button" className="btn btn-primary" onClick={() => navigate('/masters/roles')}>
          ← Quay lại Danh mục Vai trò
        </button>
      </div>
    );
  }

  const piiCount = (matrix.permissions || []).filter(
    (p) => (directGrantSet.has(p.code.toUpperCase()) || inheritedGrantSet.has(p.code.toUpperCase())) &&
      ['BASIC_PII', 'SENSITIVE_PII', 'FINANCIAL_CRITICAL'].includes(String(p.dataClassification || '').toUpperCase())
  ).length;

  return (
    <div>
      {/* Header & Breadcrumb */}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-header" style={{ marginBottom: 10 }}>
          <div>
            <div style={{ fontSize: 12, color: '#64748b', marginBottom: 4 }}>
              <Link to="/masters/roles" style={{ color: '#00703c', textDecoration: 'none', fontWeight: 600 }}>
                Danh mục Vai trò
              </Link>{' '}
              / <span className="mono">{roleCode}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>{role.name || roleCode}</h1>
              <span className="badge badge-blue mono">{roleCode}</span>
              <span className={`badge ${riskBadgeClass(role.riskLevel)}`}>{role.riskLevel || 'MEDIUM'}</span>
              <span className="badge badge-slate">{role.roleType || 'BUSINESS'}</span>
              {role.allowBreakGlass ? <span className="badge badge-amber">Break-Glass Enabled</span> : null}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm" onClick={() => navigate('/masters/roles')}>
              ← Danh sách Vai trò
            </button>
            <button type="button" className="btn btn-sm btn-danger" onClick={handleDeleteRole}>
              Xóa vai trò
            </button>
          </div>
        </div>

        <div className="kpi-grid" style={{ marginBottom: 0 }}>
          <div className="kpi-card">
            <div className="kpi-label">Quyền trực tiếp / kế thừa</div>
            <div className="kpi-value">{directGrantSet.size} <span style={{ fontSize: 14, color: '#64748b' }}>+ {inheritedGrantSet.size}</span></div>
            <div className="kpi-sub">{piiCount} quyền PII / Tài chính trọng yếu</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Nhân sự Active / JIT</div>
            <div className="kpi-value">{assignments.length}</div>
            <div className="kpi-sub">JIT tối đa: {role.maxJitHours ?? 72} giờ</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Hạn mức Phê duyệt</div>
            <div className="kpi-value" style={{ fontSize: 18 }}>{fmtMoney(role.maxApprovalAmountVnd)}</div>
            <div className="kpi-sub">Chủ sở hữu: {role.ownerUserKey || 'Chưa gán'}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Xung đột SoD liên quan</div>
            <div className="kpi-value" style={{ color: roleSodViolations.length > 0 ? '#dc2626' : '#00703c' }}>
              {roleSodViolations.length}
            </div>
            <div className="kpi-sub">{roleSodRules.length} quy tắc SoD áp dụng</div>
          </div>
        </div>
      </div>

      {/* Main 5-Tab Workspace */}
      <div className="card">
        <TabStrip
          active={tab}
          onChange={setTab}
          tabs={[
            { key: 'attributes', label: '1. Thuộc tính & Hạn mức' },
            { key: 'permissions', label: '2. Ma trận Quyền & PII', count: directGrantSet.size + inheritedGrantSet.size },
            { key: 'users', label: '3. Nhân sự Active/JIT', count: assignments.length },
            { key: 'sod', label: '4. Xung đột SoD & Cây kế thừa', count: roleSodViolations.length },
            { key: 'audit', label: '5. Audit', count: audits.length }
          ]}
        />

        {/* TAB 1: Attributes & Approval Limits */}
        {tab === 'attributes' && form && (
          <form onSubmit={saveAttributes} className="form-grid">
            <div className="form-field">
              <label>Mã vai trò (Code)</label>
              <input className="input mono" disabled value={form.code} />
            </div>
            <div className="form-field">
              <label>Tên vai trò *</label>
              <input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="form-field">
              <label>Loại vai trò</label>
              <select className="select" value={form.roleType} onChange={(e) => setForm({ ...form, roleType: e.target.value })}>
                <option value="BUSINESS">BUSINESS</option>
                <option value="SYSTEM">SYSTEM</option>
                <option value="EMERGENCY_JIT">EMERGENCY_JIT</option>
              </select>
            </div>
            <div className="form-field">
              <label>Vai trò cha (Kế thừa quyền)</label>
              <select className="select" value={form.parentRoleCode} onChange={(e) => setForm({ ...form, parentRoleCode: e.target.value })}>
                <option value="">— Không kế thừa (Cấp gốc) —</option>
                {allRoles.filter((r) => String(r.code).toUpperCase() !== roleCode).map((r) => (
                  <option key={r.code} value={r.code}>{r.code} — {r.name}</option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label>Mức rủi ro</label>
              <select className="select" value={form.riskLevel} onChange={(e) => setForm({ ...form, riskLevel: e.target.value })}>
                <option value="LOW">LOW</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="HIGH">HIGH</option>
                <option value="CRITICAL">CRITICAL</option>
              </select>
            </div>
            <div className="form-field">
              <label>Hạn mức duyệt tài chính (VNĐ)</label>
              <input
                type="number"
                className="input"
                value={form.maxApprovalAmountVnd}
                onChange={(e) => setForm({ ...form, maxApprovalAmountVnd: e.target.value })}
                placeholder="Để trống = không giới hạn"
              />
            </div>
            <div className="form-field">
              <label>Thời hạn JIT tối đa (giờ)</label>
              <input
                type="number"
                className="input"
                value={form.maxJitHours}
                onChange={(e) => setForm({ ...form, maxJitHours: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label>Chủ sở hữu vai trò (Role Owner Email)</label>
              <input
                className="input"
                value={form.ownerUserKey}
                onChange={(e) => setForm({ ...form, ownerUserKey: e.target.value })}
                placeholder="owner@vinacore.vn"
              />
            </div>
            <div className="form-field full">
              <label>Mô tả nghiệp vụ & phạm vi áp dụng</label>
              <textarea
                rows={3}
                className="textarea"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
            <div className="form-field full" style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <input
                  type="checkbox"
                  checked={form.allowBreakGlass}
                  onChange={(e) => setForm({ ...form, allowBreakGlass: e.target.checked })}
                />
                Cho phép Break-Glass khẩn cấp (yêu cầu duyệt 2 cấp L1/L2)
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                />
                Đang kích hoạt sử dụng
              </label>
            </div>
            <div className="form-field full" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Đang lưu...' : 'Lưu Thuộc tính & Hạn mức'}
              </button>
            </div>
          </form>
        )}

        {/* TAB 2: Permission Matrix & PII */}
        {tab === 'permissions' && (
          <div>
            <div className="toolbar">
              <div className="toolbar-left">
                <input
                  className="input"
                  style={{ minWidth: 240 }}
                  placeholder="Tìm mã quyền, mô tả..."
                  value={permQuery}
                  onChange={(e) => setPermQuery(e.target.value)}
                />
                <select className="select" value={permModule} onChange={(e) => setPermModule(e.target.value)}>
                  <option value="">Tất cả phân hệ ({modules.length})</option>
                  {modules.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
                <select className="select" value={permPii} onChange={(e) => setPermPii(e.target.value)}>
                  <option value="">Tất cả phân loại PII</option>
                  <option value="PUBLIC">PUBLIC</option>
                  <option value="INTERNAL">INTERNAL</option>
                  <option value="BASIC_PII">BASIC_PII</option>
                  <option value="SENSITIVE_PII">SENSITIVE_PII</option>
                  <option value="FINANCIAL_CRITICAL">FINANCIAL_CRITICAL</option>
                </select>
              </div>
              <div style={{ fontSize: 12, color: '#64748b' }}>
                Đang hiển thị {filteredPermissions.length} quyền · Bật/tắt trực tiếp để cập nhật CSDL ngay lập tức
              </div>
            </div>

            <div className="table-wrap" data-no-row-detail="true">
              <table>
                <thead>
                  <tr>
                    <th>Mã quyền</th>
                    <th>Mô tả nghiệp vụ</th>
                    <th>Phân hệ</th>
                    <th>Phân loại PII (PDPL)</th>
                    <th>Điểm rủi ro</th>
                    <th>Nguồn hiệu lực</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPermissions.map((p) => {
                    const codeUp = String(p.code).toUpperCase();
                    const isDirect = directGrantSet.has(codeUp);
                    const isInherited = inheritedGrantSet.has(codeUp);
                    return (
                      <tr key={p.code} style={isDirect ? { background: '#f0fdf4' } : undefined}>
                        <td className="mono" style={{ fontWeight: 700 }}>{p.code}</td>
                        <td>{p.name}</td>
                        <td><span className="badge badge-blue">{p.module || 'General'}</span></td>
                        <td><span className={`badge ${riskBadgeClass(p.dataClassification)}`}>{p.dataClassification || 'INTERNAL'}</span></td>
                        <td className="mono">{p.riskScore ?? 0}</td>
                        <td>
                          {isDirect ? <span className="badge badge-green">Trực tiếp</span> : null}{' '}
                          {isInherited ? <span className="badge badge-amber">Kế thừa cha</span> : null}
                          {!isDirect && !isInherited ? <span className="badge badge-slate">Chưa cấp</span> : null}
                        </td>
                        <td>
                          <button
                            type="button"
                            className={`btn btn-sm ${isDirect ? 'btn-danger' : 'btn-primary'}`}
                            onClick={() => togglePermission(p.code, isDirect)}
                          >
                            {isDirect ? 'Thu hồi' : '+ Cấp quyền'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: Active / JIT Users */}
        {tab === 'users' && (
          <div>
            <form onSubmit={handleAssignUser} className="card" style={{ background: '#f8fafc', marginBottom: 14 }}>
              <div style={{ fontWeight: 700, marginBottom: 8 }}>Gán nhanh vai trò {roleCode} cho nhân sự (Active hoặc JIT tạm thời)</div>
              <div className="form-grid">
                <div className="form-field">
                  <label>Email / UserKey *</label>
                  <input
                    className="input"
                    required
                    placeholder="user@vinacore.vn"
                    value={assignForm.userKey}
                    onChange={(e) => setAssignForm({ ...assignForm, userKey: e.target.value })}
                  />
                </div>
                <div className="form-field">
                  <label>Phạm vi đơn vị (Scope, tùy chọn)</label>
                  <input
                    className="input mono"
                    placeholder="VD: HN-BRANCH-01"
                    value={assignForm.scopeUnitCode}
                    onChange={(e) => setAssignForm({ ...assignForm, scopeUnitCode: e.target.value })}
                  />
                </div>
                <div className="form-field">
                  <label>Thời hạn JIT (giờ, trống = vĩnh viễn)</label>
                  <input
                    type="number"
                    min={1}
                    className="input"
                    placeholder={`Tối đa ${role.maxJitHours ?? 72}h`}
                    value={assignForm.durationHours}
                    onChange={(e) => setAssignForm({ ...assignForm, durationHours: e.target.value })}
                  />
                </div>
                <div className="form-field">
                  <label>Lý do cấp quyền</label>
                  <input
                    className="input"
                    placeholder="Phục vụ công việc / quyết toán..."
                    value={assignForm.reason}
                    onChange={(e) => setAssignForm({ ...assignForm, reason: e.target.value })}
                  />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
                <button type="submit" className="btn btn-primary btn-sm">+ Gán vai trò ngay</button>
              </div>
            </form>

            <div className="table-wrap" data-no-row-detail="true">
              <table>
                <thead>
                  <tr>
                    <th>Nhân sự (UserKey)</th>
                    <th>Phạm vi Đơn vị</th>
                    <th>Nguồn cấp</th>
                    <th>Hết hạn JIT</th>
                    <th>Trạng thái</th>
                    <th>Người cấp</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {assignments.map((a, i) => (
                    <tr key={a.id ?? `${a.userKey}-${i}`}>
                      <td className="mono" style={{ fontWeight: 700 }}>
                        <Link to={`/masters/users/${encodeURIComponent(a.userKey)}`} style={{ color: '#00703c', textDecoration: 'none' }}>
                          {a.userKey}
                        </Link>
                      </td>
                      <td className="mono">{a.scopeUnitCode || 'Toàn Org'}</td>
                      <td><span className="badge badge-blue">{a.assignmentSource || 'DIRECT'}</span></td>
                      <td>{a.validToUtc ? fmtDate(a.validToUtc) : 'Vĩnh viễn'}</td>
                      <td><span className={`badge ${riskBadgeClass(a.status)}`}>{a.status || 'ACTIVE'}</span></td>
                      <td>{a.grantedBy || '—'}</td>
                      <td>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <Link to={`/masters/users/${encodeURIComponent(a.userKey)}`} className="btn btn-sm">Hồ sơ 360°</Link>
                          <button type="button" className="btn btn-sm btn-danger" onClick={() => handleUnassign(a.userKey)}>Gỡ quyền</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {assignments.length === 0 && (
                    <tr><td colSpan={7} style={{ textAlign: 'center', color: '#64748b', padding: 18 }}>Chưa có nhân sự nào được gán vai trò này.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 4: SoD Conflicts & Role Hierarchy Tree */}
        {tab === 'sod' && (
          <div style={{ display: 'grid', gap: 16 }}>
            <div className="card" style={{ background: '#f8fafc', marginBottom: 0 }}>
              <h3 className="card-title" style={{ marginBottom: 10 }}>Cây Kế thừa Vai trò (Role Hierarchy Tree)</h3>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {ancestorCodes.length > 0 ? (
                  [...ancestorCodes].reverse().map((anc) => (
                    <React.Fragment key={anc}>
                      <Link to={`/masters/roles/${encodeURIComponent(anc)}`} className="btn btn-sm">
                        Cha: <span className="mono">{anc}</span>
                      </Link>
                      <span style={{ color: '#94a3b8', fontWeight: 700 }}>→</span>
                    </React.Fragment>
                  ))
                ) : (
                  <span className="badge badge-slate">Cấp gốc (Không có vai trò cha)</span>
                )}
                <span className="badge badge-green mono" style={{ padding: '5px 10px', fontSize: 12.5 }}>
                  Hiện tại: {roleCode}
                </span>
                {childRoles.length > 0 ? (
                  <>
                    <span style={{ color: '#94a3b8', fontWeight: 700 }}>→</span>
                    {childRoles.map((ch) => (
                      <Link key={ch.code} to={`/masters/roles/${encodeURIComponent(ch.code)}`} className="btn btn-sm btn-outline-teal">
                        Con: <span className="mono">{ch.code}</span>
                      </Link>
                    ))}
                  </>
                ) : (
                  <span style={{ fontSize: 12, color: '#64748b' }}>(Chưa có vai trò con kế thừa)</span>
                )}
              </div>
            </div>

            <div>
              <h3 className="card-title" style={{ marginBottom: 8 }}>Vi phạm Xung đột SoD đang phát hiện ({roleSodViolations.length})</h3>
              <div className="table-wrap" data-no-row-detail="true">
                <table>
                  <thead>
                    <tr>
                      <th>Nhân sự vi phạm</th>
                      <th>Mã quy tắc SoD</th>
                      <th>Tên quy tắc</th>
                      <th>Mức độ</th>
                      <th>Chi tiết xung đột</th>
                    </tr>
                  </thead>
                  <tbody>
                    {roleSodViolations.map((v, idx) => (
                      <tr key={idx}>
                        <td className="mono">
                          <Link to={`/masters/users/${encodeURIComponent(v.userKey || '')}`} style={{ color: '#00703c', fontWeight: 700 }}>
                            {v.userKey || '—'}
                          </Link>
                        </td>
                        <td className="mono">{v.ruleCode || '—'}</td>
                        <td>{v.ruleName || '—'}</td>
                        <td><span className={`badge ${riskBadgeClass(v.severity)}`}>{v.severity || 'HIGH'}</span></td>
                        <td style={{ fontSize: 12 }}>{v.detail || `${v.leftCode || ''} ⚔ ${v.rightCode || ''}`}</td>
                      </tr>
                    ))}
                    {roleSodViolations.length === 0 && (
                      <tr><td colSpan={5} style={{ textAlign: 'center', color: '#00703c', padding: 16 }}>Không có vi phạm SoD nào liên quan đến vai trò {roleCode}.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h3 className="card-title" style={{ marginBottom: 8 }}>Quy tắc SoD liên quan ({roleSodRules.length})</h3>
              <div className="table-wrap" data-no-row-detail="true">
                <table>
                  <thead>
                    <tr>
                      <th>Mã SoD</th>
                      <th>Tên quy tắc</th>
                      <th>Cặp xung đột</th>
                      <th>Mức độ</th>
                      <th>Chế độ chặn</th>
                      <th>Chuẩn tham chiếu</th>
                    </tr>
                  </thead>
                  <tbody>
                    {roleSodRules.map((r) => (
                      <tr key={r.ruleCode}>
                        <td className="mono" style={{ fontWeight: 700 }}>{r.ruleCode}</td>
                        <td>{r.ruleName}</td>
                        <td className="mono">{r.leftCode} ⚔ {r.rightCode}</td>
                        <td><span className={`badge ${riskBadgeClass(r.severity)}`}>{r.severity}</span></td>
                        <td><span className="badge badge-blue">{r.enforcementMode}</span></td>
                        <td>{r.complianceRef || '—'}</td>
                      </tr>
                    ))}
                    {roleSodRules.length === 0 && (
                      <tr><td colSpan={6} style={{ textAlign: 'center', color: '#64748b', padding: 14 }}>Chưa có quy tắc SoD nào gắn với vai trò này.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: Audit Logs */}
        {tab === 'audit' && (
          <div className="table-wrap" data-no-row-detail="true">
            <table>
              <thead>
                <tr>
                  <th>Thời điểm</th>
                  <th>Hành động</th>
                  <th>Người thực hiện</th>
                  <th>Đối tượng</th>
                  <th>Chi tiết</th>
                  <th>Kết quả</th>
                </tr>
              </thead>
              <tbody>
                {audits.map((a, idx) => (
                  <tr key={a.id ?? idx}>
                    <td style={{ whiteSpace: 'nowrap', fontSize: 12 }}>{fmtDate(a.timestampUtc || a.createdAtUtc)}</td>
                    <td><span className="badge badge-blue mono">{a.action}</span></td>
                    <td className="mono">{a.actor || 'system'}</td>
                    <td className="mono">{a.target || '—'}</td>
                    <td>{a.detail || a.reason || '—'}</td>
                    <td>
                      <span className={`badge ${a.allowed === false ? 'badge-red' : 'badge-green'}`}>
                        {a.allowed === false ? 'DENY' : 'ALLOW'}
                      </span>
                    </td>
                  </tr>
                ))}
                {audits.length === 0 && (
                  <tr><td colSpan={6} style={{ textAlign: 'center', color: '#64748b', padding: 18 }}>Chưa có nhật ký kiểm toán liên quan tới {roleCode}.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 2. USER DETAIL PAGE (/masters/users/:userKey) — 5 TABS
// ============================================================================
export function UserDetailPage({ onNotify }) {
  const { userKey: rawUserKey } = useParams();
  const userKey = decodeURIComponent(rawUserKey || '');
  const navigate = useNavigate();

  const [tab, setTab] = useState('profile');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState(null);
  const [effective, setEffective] = useState({ roles: [], effectiveRoles: [], permissions: [] });
  const [assignments, setAssignments] = useState([]);
  const [allRoles, setAllRoles] = useState([]);
  const [requests, setRequests] = useState([]);
  const [breakGlass, setBreakGlass] = useState([]);
  const [sodViolations, setSodViolations] = useState([]);
  const [audits, setAudits] = useState([]);

  // Quick assign & live policy check
  const [assignRoleCode, setAssignRoleCode] = useState('');
  const [assignScope, setAssignScope] = useState('');
  const [assignHours, setAssignHours] = useState('');
  const [checkPerm, setCheckPerm] = useState('');
  const [checkAmount, setCheckAmount] = useState('');
  const [checkResult, setCheckResult] = useState(null);

  const loadAll = useCallback(async () => {
    if (!userKey) return;
    setLoading(true);
    try {
      const [dirRes, effRes, assignRes, rolesRes, reqRes, bgRes, sodRes, auditRes] = await Promise.all([
        apiFetch(`/api/v1/users-directory?q=${encodeURIComponent(userKey)}&page=1&pageSize=50`),
        apiFetch(`/api/users/${encodeURIComponent(userKey)}/permissions`),
        apiFetch(`/api/v1/assignments?q=${encodeURIComponent(userKey)}&page=1&pageSize=100`),
        apiFetch('/api/v1/roles?page=1&pageSize=100'),
        apiFetch(`/api/v1/access-requests?q=${encodeURIComponent(userKey)}&page=1&pageSize=50`),
        apiFetch(`/api/v1/break-glass?q=${encodeURIComponent(userKey)}&page=1&pageSize=50`),
        apiFetch('/api/v1/sod-violations/scan'),
        apiFetch(`/api/v1/audit-logs?q=${encodeURIComponent(userKey)}&page=1&pageSize=50`)
      ]);

      const matched = (dirRes?.items || []).find(
        (u) => String(u.userKey).toLowerCase() === userKey.toLowerCase()
      ) || {
        userKey,
        employeeCode: '',
        fullName: userKey,
        jobTitle: '',
        departmentUnitCode: '',
        managerUserKey: '',
        employmentType: 'FULLTIME',
        clearanceLevel: 2,
        status: 'ACTIVE',
        mfaEnabled: true
      };

      setProfile(matched);
      setForm({
        userKey: matched.userKey,
        employeeCode: matched.employeeCode || '',
        fullName: matched.fullName || userKey,
        jobTitle: matched.jobTitle || '',
        departmentUnitCode: matched.departmentUnitCode || '',
        managerUserKey: matched.managerUserKey || '',
        employmentType: matched.employmentType || 'FULLTIME',
        clearanceLevel: matched.clearanceLevel ?? 2,
        status: matched.status || 'ACTIVE',
        mfaEnabled: matched.mfaEnabled !== false
      });
      setEffective(effRes || { roles: [], effectiveRoles: [], permissions: [] });
      setAssignments((assignRes?.items || []).filter((a) => String(a.userKey).toLowerCase() === userKey.toLowerCase()));
      setAllRoles(rolesRes?.items || []);
      setRequests(reqRes?.items || []);
      setBreakGlass(bgRes?.items || []);
      const allSod = sodRes?.items || sodRes?.violations || [];
      setSodViolations(allSod.filter((v) => String(v.userKey || '').toLowerCase() === userKey.toLowerCase()));
      setAudits(auditRes?.items || []);
      if ((effRes?.permissions || []).length > 0 && !checkPerm) {
        setCheckPerm(effRes.permissions[0]);
      }
    } catch (err) {
      onNotify?.(err.message || 'Không tải được hồ sơ nhân sự.', true);
    } finally {
      setLoading(false);
    }
  }, [userKey, onNotify]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useVinaPageExport({
    title: `Hồ sơ Phân quyền 360° — ${userKey}`,
    onExportExcel: () => exportTableXlsx(
      `Quyền Hiệu lực Nhân sự ${userKey}`,
      'UserPermissions',
      ['Nhân sự', 'Vai trò trực tiếp', 'Vai trò kế thừa', 'Mã quyền hiệu lực'],
      (effective.permissions || []).map((p) => [
        userKey,
        (effective.roles || []).join(', '),
        (effective.effectiveRoles || []).join(', '),
        p
      ]),
      slugifyFileName(`user-${userKey}`)
    ),
    onExportPdf: () => exportTablePdf(
      `HỒ SƠ PHÂN QUYỀN 360° — ${userKey}`,
      `${profile?.fullName || userKey} · Đơn vị: ${profile?.departmentUnitCode || '—'} · Trạng thái: ${profile?.status || 'ACTIVE'}`,
      ['Mã quyền hiệu lực', 'Vai trò đang giữ', 'Trạng thái'],
      (effective.permissions || []).map((p) => [p, (effective.effectiveRoles || []).join(', '), profile?.status || 'ACTIVE']),
      false,
      slugifyFileName(`user-${userKey}`)
    )
  }, [userKey, profile, effective]);

  const saveProfile = async (e) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    try {
      await apiFetch(`/api/v1/users-directory/${encodeURIComponent(userKey)}`, {
        method: 'PUT',
        body: JSON.stringify({ ...form, clearanceLevel: Number(form.clearanceLevel) || 2 })
      });
      onNotify?.(`Đã lưu hồ sơ nhân sự ${userKey}`);
      await loadAll();
    } catch (err) {
      onNotify?.(err.message, true);
    } finally {
      setSaving(false);
    }
  };

  const assignRole = async (e) => {
    e.preventDefault();
    if (!assignRoleCode) return;
    try {
      const res = await apiFetch(`/api/users/${encodeURIComponent(userKey)}/assign`, {
        method: 'POST',
        body: JSON.stringify({
          roleCode: assignRoleCode,
          scopeUnitCode: assignScope.trim() || null,
          durationHours: assignHours ? Number(assignHours) : null,
          reason: 'Gán từ Hồ sơ Nhân sự 360°'
        })
      });
      if (res?.sodConflicts?.length > 0) {
        onNotify?.(`Đã gán ${assignRoleCode}, cảnh báo ${res.sodConflicts.length} xung đột SoD!`);
      } else {
        onNotify?.(`Đã gán vai trò ${assignRoleCode} cho ${userKey}`);
      }
      setAssignRoleCode('');
      setAssignScope('');
      setAssignHours('');
      await loadAll();
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  const unassignRole = async (roleCode) => {
    if (!window.confirm(`Thu hồi vai trò ${roleCode} khỏi ${userKey}?`)) return;
    try {
      await apiFetch(`/api/users/${encodeURIComponent(userKey)}/unassign`, {
        method: 'POST',
        body: JSON.stringify({ roleCode })
      });
      onNotify?.(`Đã thu hồi vai trò ${roleCode}`);
      await loadAll();
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  const runPolicyCheck = async (e) => {
    e.preventDefault();
    if (!checkPerm.trim()) return;
    try {
      const res = await apiFetch('/api/check', {
        method: 'POST',
        body: JSON.stringify({
          userKey,
          permissionCode: checkPerm.trim(),
          amountVnd: checkAmount ? Number(checkAmount) : null
        })
      });
      setCheckResult(res);
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  if (loading && !profile) {
    return <div className="card">Đang tải hồ sơ phân quyền 360° cho {userKey}...</div>;
  }

  return (
    <div>
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-header" style={{ marginBottom: 10 }}>
          <div>
            <div style={{ fontSize: 12, color: '#64748b', marginBottom: 4 }}>
              <Link to="/masters/users" style={{ color: '#00703c', textDecoration: 'none', fontWeight: 600 }}>
                Danh bạ Định danh Nhân sự
              </Link>{' '}
              / <span className="mono">{userKey}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>{profile?.fullName || userKey}</h1>
              <span className="badge badge-blue mono">{userKey}</span>
              <span className={`badge ${riskBadgeClass(profile?.status)}`}>{profile?.status || 'ACTIVE'}</span>
              {profile?.mfaEnabled ? <span className="badge badge-green">MFA Bật</span> : <span className="badge badge-red">Chưa MFA</span>}
            </div>
          </div>
          <button type="button" className="btn btn-sm" onClick={() => navigate('/masters/users')}>
            ← Danh bạ Nhân sự
          </button>
        </div>

        <div className="kpi-grid" style={{ marginBottom: 0 }}>
          <div className="kpi-card">
            <div className="kpi-label">Vai trò Trực tiếp / Hiệu lực</div>
            <div className="kpi-value">{(effective.roles || []).length} / {(effective.effectiveRoles || []).length}</div>
            <div className="kpi-sub">Đơn vị: {profile?.departmentUnitCode || 'Chưa gán'}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Tổng Quyền Hiệu lực</div>
            <div className="kpi-value">{(effective.permissions || []).length}</div>
            <div className="kpi-sub">Mức bảo mật: Level {profile?.clearanceLevel ?? 2}</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Yêu cầu JIT / Break-Glass</div>
            <div className="kpi-value">{requests.length} / {breakGlass.length}</div>
            <div className="kpi-sub">Phiếu cấp quyền & phiên khẩn cấp</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Vi phạm SoD</div>
            <div className="kpi-value" style={{ color: sodViolations.length > 0 ? '#dc2626' : '#00703c' }}>
              {sodViolations.length}
            </div>
            <div className="kpi-sub">{sodViolations.length > 0 ? 'Cần rà soát & xử lý ngay' : 'Trạng thái tuân thủ sạch'}</div>
          </div>
        </div>
      </div>

      <div className="card">
        <TabStrip
          active={tab}
          onChange={setTab}
          tabs={[
            { key: 'profile', label: '1. Hồ sơ & Định danh' },
            { key: 'roles', label: '2. Vai trò & Quyền hiệu lực', count: (effective.permissions || []).length },
            { key: 'jit', label: '3. Yêu cầu JIT & Break-Glass', count: requests.length + breakGlass.length },
            { key: 'sod', label: '4. Xung đột SoD & Thử Chính sách', count: sodViolations.length },
            { key: 'audit', label: '5. Audit', count: audits.length }
          ]}
        />

        {/* TAB 1: Profile */}
        {tab === 'profile' && form && (
          <form onSubmit={saveProfile} className="form-grid">
            <div className="form-field">
              <label>UserKey (Email / Sub)</label>
              <input className="input mono" disabled value={form.userKey} />
            </div>
            <div className="form-field">
              <label>Mã nhân viên</label>
              <input className="input mono" value={form.employeeCode} onChange={(e) => setForm({ ...form, employeeCode: e.target.value })} />
            </div>
            <div className="form-field">
              <label>Họ và tên *</label>
              <input className="input" required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
            </div>
            <div className="form-field">
              <label>Chức danh</label>
              <input className="input" value={form.jobTitle} onChange={(e) => setForm({ ...form, jobTitle: e.target.value })} />
            </div>
            <div className="form-field">
              <label>Mã đơn vị công tác</label>
              <input className="input mono" value={form.departmentUnitCode} onChange={(e) => setForm({ ...form, departmentUnitCode: e.target.value })} />
            </div>
            <div className="form-field">
              <label>Quản lý trực tiếp</label>
              <input className="input" value={form.managerUserKey} onChange={(e) => setForm({ ...form, managerUserKey: e.target.value })} />
            </div>
            <div className="form-field">
              <label>Loại nhân sự</label>
              <select className="select" value={form.employmentType} onChange={(e) => setForm({ ...form, employmentType: e.target.value })}>
                <option value="FULLTIME">FULLTIME</option>
                <option value="CONTRACTOR">CONTRACTOR</option>
                <option value="DEALER">DEALER</option>
                <option value="SERVICE_ACCT">SERVICE_ACCT</option>
              </select>
            </div>
            <div className="form-field">
              <label>Mức bảo mật (1–4)</label>
              <input type="number" min={1} max={4} className="input" value={form.clearanceLevel} onChange={(e) => setForm({ ...form, clearanceLevel: e.target.value })} />
            </div>
            <div className="form-field">
              <label>Trạng thái (OFFBOARDED tự thu hồi quyền)</label>
              <select className="select" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="ACTIVE">Đang hoạt động</option>
                <option value="ON_LEAVE">Đang nghỉ phép</option>
                <option value="SUSPENDED">Tạm khóa</option>
                <option value="OFFBOARDED">Đã nghỉ việc</option>
              </select>
            </div>
            <div className="form-field" style={{ justifyContent: 'center' }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginTop: 18 }}>
                <input type="checkbox" checked={form.mfaEnabled} onChange={(e) => setForm({ ...form, mfaEnabled: e.target.checked })} />
                Đã kích hoạt xác thực đa yếu tố (MFA)
              </label>
            </div>
            <div className="form-field full" style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? 'Đang lưu...' : 'Lưu Hồ sơ Định danh'}
              </button>
            </div>
          </form>
        )}

        {/* TAB 2: Effective Roles & Permissions */}
        {tab === 'roles' && (
          <div style={{ display: 'grid', gap: 16 }}>
            <form onSubmit={assignRole} className="card" style={{ background: '#f8fafc', marginBottom: 0 }}>
              <div style={{ fontWeight: 700, marginBottom: 8 }}>Gán thêm vai trò cho {userKey}</div>
              <div className="form-grid">
                <div className="form-field">
                  <label>Chọn Vai trò *</label>
                  <select className="select" required value={assignRoleCode} onChange={(e) => setAssignRoleCode(e.target.value)}>
                    <option value="">— Chọn vai trò —</option>
                    {allRoles.map((r) => (
                      <option key={r.code} value={r.code}>{r.code} — {r.name} ({r.riskLevel})</option>
                    ))}
                  </select>
                </div>
                <div className="form-field">
                  <label>Phạm vi đơn vị (Scope)</label>
                  <input className="input mono" placeholder="Để trống = toàn Org" value={assignScope} onChange={(e) => setAssignScope(e.target.value)} />
                </div>
                <div className="form-field">
                  <label>Thời hạn JIT (giờ)</label>
                  <input type="number" min={1} className="input" placeholder="Trống = vĩnh viễn" value={assignHours} onChange={(e) => setAssignHours(e.target.value)} />
                </div>
                <div className="form-field" style={{ justifyContent: 'flex-end' }}>
                  <button type="submit" className="btn btn-primary">+ Gán vai trò</button>
                </div>
              </div>
            </form>

            <div className="table-wrap" data-no-row-detail="true">
              <table>
                <thead>
                  <tr>
                    <th>Vai trò</th>
                    <th>Phạm vi Đơn vị</th>
                    <th>Nguồn cấp</th>
                    <th>Hết hạn JIT</th>
                    <th>Trạng thái</th>
                    <th>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {assignments.map((a, idx) => (
                    <tr key={a.id ?? idx}>
                      <td className="mono" style={{ fontWeight: 700 }}>
                        <Link to={`/masters/roles/${encodeURIComponent(a.roleCode)}`} style={{ color: '#00703c', textDecoration: 'none' }}>
                          {a.roleCode}
                        </Link>
                      </td>
                      <td className="mono">{a.scopeUnitCode || 'Toàn Org'}</td>
                      <td><span className="badge badge-blue">{a.assignmentSource || 'DIRECT'}</span></td>
                      <td>{a.validToUtc ? fmtDate(a.validToUtc) : 'Vĩnh viễn'}</td>
                      <td><span className={`badge ${riskBadgeClass(a.status)}`}>{a.status || 'ACTIVE'}</span></td>
                      <td>
                        <button type="button" className="btn btn-sm btn-danger" onClick={() => unassignRole(a.roleCode)}>
                          Thu hồi
                        </button>
                      </td>
                    </tr>
                  ))}
                  {assignments.length === 0 && (
                    <tr><td colSpan={6} style={{ textAlign: 'center', color: '#64748b', padding: 14 }}>Nhân sự chưa được gán vai trò trực tiếp nào.</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            <div>
              <h3 className="card-title" style={{ marginBottom: 8 }}>
                Danh sách Quyền Hiệu lực ({(effective.permissions || []).length}) — gồm kế thừa từ {(effective.effectiveRoles || []).join(', ') || 'không có'}
              </h3>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {(effective.permissions || []).map((p) => (
                  <span key={p} className="badge badge-blue mono" style={{ padding: '5px 9px' }}>{p}</span>
                ))}
                {(effective.permissions || []).length === 0 && (
                  <span style={{ color: '#64748b' }}>Chưa có quyền hiệu lực nào.</span>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: Access Requests & Break-Glass */}
        {tab === 'jit' && (
          <div style={{ display: 'grid', gap: 16 }}>
            <div>
              <h3 className="card-title" style={{ marginBottom: 8 }}>Yêu cầu Truy cập & JIT ({requests.length})</h3>
              <div className="table-wrap" data-no-row-detail="true">
                <table>
                  <thead>
                    <tr>
                      <th>Mã phiếu</th>
                      <th>Vai trò yêu cầu</th>
                      <th>Thời hạn JIT</th>
                      <th>Trạng thái</th>
                      <th>Lý do</th>
                      <th>Thời điểm tạo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {requests.map((r) => (
                      <tr key={r.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/access-requests/${r.id}`)}>
                        <td className="mono" style={{ fontWeight: 700, color: '#00703c' }}>{r.requestNo || r.ticketCode || `#${r.id}`}</td>
                        <td><span className="badge badge-blue mono">{r.roleCode}</span></td>
                        <td>{r.durationHours ? `${r.durationHours}h` : 'Vĩnh viễn'}</td>
                        <td><span className={`badge ${riskBadgeClass(r.status)}`}>{r.status}</span></td>
                        <td>{r.businessReason || r.justification || r.reason || '—'}</td>
                        <td style={{ fontSize: 12 }}>{fmtDate(r.createdAtUtc)}</td>
                      </tr>
                    ))}
                    {requests.length === 0 && (
                      <tr><td colSpan={6} style={{ textAlign: 'center', color: '#64748b', padding: 14 }}>Không có phiếu yêu cầu truy cập nào.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h3 className="card-title" style={{ marginBottom: 8 }}>Phiên Khẩn cấp Break-Glass ({breakGlass.length})</h3>
              <div className="table-wrap" data-no-row-detail="true">
                <table>
                  <thead>
                    <tr>
                      <th>Sự cố (Incident)</th>
                      <th>Vai trò nâng quyền</th>
                      <th>Trạng thái</th>
                      <th>Duyệt L1 / L2</th>
                      <th>Hết hạn</th>
                    </tr>
                  </thead>
                  <tbody>
                    {breakGlass.map((b) => (
                      <tr key={b.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/break-glass/${b.id}`)}>
                        <td className="mono" style={{ fontWeight: 700, color: '#00703c' }}>
                          {b.sessionNo || b.incidentTicketNo || b.incidentRef || `#${b.id}`}
                          {b.incidentTicketNo && b.sessionNo ? ` (${b.incidentTicketNo})` : ''}
                        </td>
                        <td><span className="badge badge-red mono">{b.roleCode}</span></td>
                        <td><span className={`badge ${riskBadgeClass(b.status)}`}>{b.status}</span></td>
                        <td style={{ fontSize: 12 }}>{b.firstApprover || b.approverL1 || '—'} / {b.secondApprover || b.approverL2 || '—'}</td>
                        <td style={{ fontSize: 12 }}>{fmtDate(b.expiresAtUtc)}</td>
                      </tr>
                    ))}
                    {breakGlass.length === 0 && (
                      <tr><td colSpan={5} style={{ textAlign: 'center', color: '#64748b', padding: 14 }}>Không có phiên Break-Glass nào.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: SoD & Live Policy Evaluator */}
        {tab === 'sod' && (
          <div style={{ display: 'grid', gap: 16 }}>
            <div>
              <h3 className="card-title" style={{ marginBottom: 8 }}>Cảnh báo Xung đột SoD của nhân sự ({sodViolations.length})</h3>
              <div className="table-wrap" data-no-row-detail="true">
                <table>
                  <thead>
                    <tr>
                      <th>Mã quy tắc</th>
                      <th>Tên quy tắc</th>
                      <th>Mức độ</th>
                      <th>Cặp xung đột</th>
                      <th>Chế độ xử lý</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sodViolations.map((v, i) => (
                      <tr key={i}>
                        <td className="mono" style={{ fontWeight: 700 }}>{v.ruleCode}</td>
                        <td>{v.ruleName}</td>
                        <td><span className={`badge ${riskBadgeClass(v.severity)}`}>{v.severity}</span></td>
                        <td className="mono">{v.leftCode} ⚔ {v.rightCode}</td>
                        <td><span className="badge badge-amber">{v.enforcementMode || 'WARN'}</span></td>
                      </tr>
                    ))}
                    {sodViolations.length === 0 && (
                      <tr><td colSpan={5} style={{ textAlign: 'center', color: '#00703c', padding: 14 }}>Không phát hiện xung đột SoD nào cho {userKey}.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <form onSubmit={runPolicyCheck} className="card" style={{ background: '#f8fafc', marginBottom: 0 }}>
              <h3 className="card-title" style={{ marginBottom: 10 }}>Mô phỏng kiểm tra quyền trực tiếp (Live Policy Evaluator)</h3>
              <div className="form-grid">
                <div className="form-field">
                  <label>Mã quyền cần kiểm tra *</label>
                  <input className="input mono" required value={checkPerm} onChange={(e) => setCheckPerm(e.target.value)} placeholder="VD: FINANCE.PAYMENT.APPROVE" />
                </div>
                <div className="form-field">
                  <label>Giá trị giao dịch (VNĐ, tùy chọn)</label>
                  <input type="number" className="input" value={checkAmount} onChange={(e) => setCheckAmount(e.target.value)} placeholder="VD: 50000000" />
                </div>
                <div className="form-field" style={{ justifyContent: 'flex-end' }}>
                  <button type="submit" className="btn btn-primary">Chạy thử Chính sách</button>
                </div>
              </div>
              {checkResult && (
                <div style={{ marginTop: 12, padding: 12, borderRadius: 8, background: checkResult.allowed ? '#ecfdf5' : '#fef2f2', border: `1px solid ${checkResult.allowed ? '#86efac' : '#fecaca'}` }}>
                  <div style={{ fontWeight: 800, color: checkResult.allowed ? '#00703c' : '#dc2626', marginBottom: 4 }}>
                    Kết quả: {checkResult.allowed ? 'ALLOW — Được phép thực thi' : 'DENY — Bị chặn bởi chính sách'}
                  </div>
                  <div style={{ fontSize: 12.5, color: '#334155' }}>
                    {checkResult.reason || checkResult.decisionReason || JSON.stringify(checkResult)}
                  </div>
                </div>
              )}
            </form>
          </div>
        )}

        {/* TAB 5: Audit */}
        {tab === 'audit' && (
          <div className="table-wrap" data-no-row-detail="true">
            <table>
              <thead>
                <tr>
                  <th>Thời điểm</th>
                  <th>Hành động</th>
                  <th>Người thực hiện</th>
                  <th>Đối tượng</th>
                  <th>Chi tiết</th>
                  <th>Kết quả</th>
                </tr>
              </thead>
              <tbody>
                {audits.map((a, idx) => (
                  <tr key={a.id ?? idx}>
                    <td style={{ whiteSpace: 'nowrap', fontSize: 12 }}>{fmtDate(a.timestampUtc || a.createdAtUtc)}</td>
                    <td><span className="badge badge-blue mono">{a.action}</span></td>
                    <td className="mono">{a.actor || 'system'}</td>
                    <td className="mono">{a.target || '—'}</td>
                    <td>{a.detail || a.reason || '—'}</td>
                    <td>
                      <span className={`badge ${a.allowed === false ? 'badge-red' : 'badge-green'}`}>
                        {a.allowed === false ? 'DENY' : 'ALLOW'}
                      </span>
                    </td>
                  </tr>
                ))}
                {audits.length === 0 && (
                  <tr><td colSpan={6} style={{ textAlign: 'center', color: '#64748b', padding: 18 }}>Chưa có nhật ký kiểm toán nào cho nhân sự này.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 3. RECERTIFICATION DETAIL PAGE (/recertification/:id)
// ============================================================================
export function RecertificationDetailPage({ onNotify }) {
  const { id } = useParams();
  const navigate = useNavigate();

  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [decisionFilter, setDecisionFilter] = useState('');
  const [sodOnly, setSodOnly] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await apiFetch(`/api/v1/reviews/campaigns/${encodeURIComponent(id)}`);
      setDetail(res);
    } catch (err) {
      onNotify?.(err.message || 'Không tải được chi tiết chiến dịch rà soát.', true);
    } finally {
      setLoading(false);
    }
  }, [id, onNotify]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const filteredItems = useMemo(() => {
    const kw = q.trim().toLowerCase();
    return (detail?.items || []).filter((it) => {
      if (decisionFilter && String(it.decision) !== decisionFilter) return false;
      if (sodOnly && !it.hasSodConflict) return false;
      if (kw && !`${it.userKey} ${it.roleCode} ${it.riskLevel} ${it.reviewerComment || ''}`.toLowerCase().includes(kw)) return false;
      return true;
    });
  }, [detail, q, decisionFilter, sodOnly]);

  useVinaPageExport({
    title: detail?.campaign?.code ? `Rà soát Quyền (${detail.campaign.code})` : 'Chi tiết Chiến dịch Rà soát',
    onExportExcel: () => exportTableXlsx(
      `Chi tiết Rà soát Quyền — ${detail?.campaign?.name || id}`,
      'RaSoatDinhKy',
      ['Nhân sự', 'Vai trò', 'Mức rủi ro', 'Cảnh báo SoD', 'Quyết định', 'Người duyệt / Chuyển cấp', 'Ghi chú'],
      filteredItems.map((it) => [
        it.userKey, it.roleCode, it.riskLevel, it.hasSodConflict ? 'Có SoD' : 'Sạch',
        it.decision, it.escalateToUserKey || it.decidedBy || 'Chờ thẩm định', it.reviewerComment || ''
      ]),
      `ra-soat-dinh-ky-${detail?.campaign?.code || id}`,
      `Trạng thái: ${detail?.campaign?.status || ''} · Tiến độ: ${detail?.completionPct ?? 0}%`
    ),
    onExportPdf: () => exportTablePdf(
      `CHI TIẾT RÀ SOÁT PHÂN QUYỀN — ${detail?.campaign?.code || id}`,
      `${detail?.campaign?.name || ''} · Tiến độ: ${detail?.completionPct ?? 0}%`,
      ['Nhân sự', 'Vai trò', 'Rủi ro', 'SoD', 'Quyết định', 'Người duyệt'],
      filteredItems.map((it) => [
        it.userKey, it.roleCode, it.riskLevel, it.hasSodConflict ? 'Có SoD' : 'Sạch',
        it.decision, it.escalateToUserKey || it.decidedBy || 'Chờ thẩm định'
      ]),
      true,
      `ra-soat-dinh-ky-${detail?.campaign?.code || id}`
    )
  }, [detail, filteredItems, id]);

  const decideItem = async (itemId, decision) => {
    let comment = 'Đã xác nhận đúng nhiệm vụ hiện tại';
    let escalateToUserKey = null;

    if (decision === 'REVOKE') {
      const input = window.prompt('Ghi chú lý do thu hồi quyền:', 'Không còn nhu cầu sử dụng');
      if (input === null) return;
      comment = input || 'Không còn nhu cầu sử dụng';
    } else if (decision === 'ESCALATE') {
      const target = window.prompt('Chuyển cấp thẩm định tới (Email Quản lý / DPO):', 'admin@minisso.dev');
      if (target === null) return;
      escalateToUserKey = target.trim() || 'admin@minisso.dev';
      comment = `Chuyển cấp thẩm định lên ${escalateToUserKey} do có rủi ro cao/SoD`;
    }

    try {
      await apiFetch(`/api/v1/reviews/campaigns/${encodeURIComponent(id)}/decide`, {
        method: 'POST',
        body: JSON.stringify({ itemId, decision, comment, escalateToUserKey })
      });
      onNotify?.(`Đã ghi nhận quyết định ${decision}`);
      await loadDetail();
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  const completeCampaign = async () => {
    if (!window.confirm('Đóng chiến dịch rà soát? Mọi quyền HIGH/CRITICAL chưa xác nhận sẽ bị tự động thu hồi!')) return;
    try {
      await apiFetch(`/api/v1/reviews/campaigns/${encodeURIComponent(id)}/complete`, { method: 'POST' });
      onNotify?.('Đã đóng chiến dịch rà soát định kỳ');
      await loadDetail();
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  const downloadCampaignPdf = async () => {
    if (!detail?.campaign) return;
    try {
      await downloadBinary(
        `/api/v1/reviews/campaigns/${detail.campaign.id}/evidence.pdf`,
        `minirbac-recertification-${(detail.campaign.code || 'campaign').toLowerCase()}.pdf`
      );
      onNotify?.(`Đã xuất PDF Nghiệm thu Chiến dịch ${detail.campaign.code}`);
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  if (loading && !detail) {
    return <div className="card">Đang tải chiến dịch rà soát #{id}...</div>;
  }

  if (!detail?.campaign) {
    return (
      <div className="card">
        <h2 className="card-title">Không tìm thấy chiến dịch rà soát #{id}</h2>
        <button type="button" className="btn btn-primary" onClick={() => navigate('/recertification')}>
          ← Quay lại Danh sách Chiến dịch
        </button>
      </div>
    );
  }

  const c = detail.campaign;
  const items = detail.items || [];
  const certifyCount = items.filter((i) => i.decision === 'CERTIFY').length;
  const revokeCount = items.filter((i) => i.decision === 'REVOKE').length;
  const escalateCount = items.filter((i) => i.decision === 'ESCALATE').length;
  const pendingCount = items.filter((i) => !i.decision || i.decision === 'PENDING').length;

  return (
    <div>
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-header" style={{ marginBottom: 10 }}>
          <div>
            <div style={{ fontSize: 12, color: '#64748b', marginBottom: 4 }}>
              <Link to="/recertification" style={{ color: '#00703c', textDecoration: 'none', fontWeight: 600 }}>
                Rà soát Định kỳ Theo Quý
              </Link>{' '}
              / <span className="mono">{c.code}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>{c.name}</h1>
              <span className="badge badge-blue mono">{c.quarter}</span>
              <span className={`badge ${riskBadgeClass(c.status)}`}>{c.status}</span>
            </div>
            <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 4 }}>
              Phạm vi: {c.scopeFilter || 'Toàn bộ quyền hiệu lực'} · Hạn chót: {new Date(c.dueDateUtc).toLocaleDateString('vi-VN')}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm" onClick={() => navigate('/recertification')}>
              ← Danh sách Chiến dịch
            </button>
            <button type="button" className="btn btn-sm btn-outline-teal" onClick={downloadCampaignPdf}>
              Xuất PDF Nghiệm thu
            </button>
            {c.status === 'IN_PROGRESS' && (
              <button type="button" className="btn btn-sm btn-primary" onClick={completeCampaign}>
                Đóng Chiến dịch &amp; Thu hồi Quá hạn
              </button>
            )}
          </div>
        </div>

        <div className="kpi-grid" style={{ marginBottom: 0 }}>
          <div className="kpi-card">
            <div className="kpi-label">Tiến độ Hoàn tất</div>
            <div className="kpi-value">{detail.completionPct ?? 0}%</div>
            <div style={{ height: 6, background: '#e2e8f0', borderRadius: 99, overflow: 'hidden', marginTop: 6 }}>
              <div style={{ width: `${Math.min(100, detail.completionPct || 0)}%`, height: '100%', background: '#00703c' }} />
            </div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Giữ quyền (CERTIFY)</div>
            <div className="kpi-value" style={{ color: '#00703c' }}>{certifyCount}</div>
            <div className="kpi-sub">Đã thẩm định hợp lệ</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Thu hồi (REVOKE)</div>
            <div className="kpi-value" style={{ color: '#dc2626' }}>{revokeCount}</div>
            <div className="kpi-sub">Đã gỡ quyền không cần thiết</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Chuyển cấp / Chờ duyệt</div>
            <div className="kpi-value" style={{ color: '#d97706' }}>{escalateCount} / {pendingCount}</div>
            <div className="kpi-sub">Tổng {items.length} mục cần rà soát</div>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="toolbar">
          <div className="toolbar-left">
            <input
              className="input"
              style={{ minWidth: 240 }}
              placeholder="Tìm nhân sự, vai trò, ghi chú..."
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <select className="select" value={decisionFilter} onChange={(e) => setDecisionFilter(e.target.value)}>
              <option value="">Tất cả Quyết định</option>
              <option value="PENDING">PENDING (Chờ duyệt)</option>
              <option value="CERTIFY">CERTIFY (Giữ quyền)</option>
              <option value="REVOKE">REVOKE (Thu hồi)</option>
              <option value="ESCALATE">ESCALATE (Chuyển cấp)</option>
            </select>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
              <input type="checkbox" checked={sodOnly} onChange={(e) => setSodOnly(e.target.checked)} />
              Chỉ hiện mục có cảnh báo SoD
            </label>
          </div>
          <span style={{ fontSize: 12, color: '#64748b' }}>Hiển thị {filteredItems.length} / {items.length} mục</span>
        </div>

        <div className="table-wrap" data-no-row-detail="true">
          <table>
            <thead>
              <tr>
                <th>Nhân sự</th>
                <th>Vai trò</th>
                <th>Mức rủi ro</th>
                <th>Cảnh báo SoD</th>
                <th>Quyết định</th>
                <th>Người duyệt / Chuyển cấp</th>
                <th>Thao tác Rà soát</th>
              </tr>
            </thead>
            <tbody>
              {filteredItems.map((it) => (
                <tr key={it.id}>
                  <td className="mono">
                    <Link to={`/masters/users/${encodeURIComponent(it.userKey)}`} style={{ color: '#00703c', fontWeight: 700, textDecoration: 'none' }}>
                      {it.userKey}
                    </Link>
                  </td>
                  <td>
                    <Link to={`/masters/roles/${encodeURIComponent(it.roleCode)}`} className="badge badge-blue mono" style={{ textDecoration: 'none' }}>
                      {it.roleCode}
                    </Link>
                  </td>
                  <td><span className={`badge ${riskBadgeClass(it.riskLevel)}`}>{it.riskLevel}</span></td>
                  <td>{it.hasSodConflict ? <span className="badge badge-red">Có SoD</span> : <span className="badge badge-green">Sạch</span>}</td>
                  <td><span className={`badge ${riskBadgeClass(it.decision)}`}>{it.decision}</span></td>
                  <td style={{ fontSize: 12 }}>
                    {it.decision === 'ESCALATE' && it.escalateToUserKey ? (
                      <div><strong>↗ {it.escalateToUserKey}</strong> ({it.decidedBy})</div>
                    ) : it.decidedBy ? (
                      <div>{it.decidedBy}: {it.reviewerComment || ''}</div>
                    ) : (
                      'Chờ thẩm định'
                    )}
                  </td>
                  <td>
                    {c.status === 'IN_PROGRESS' ? (
                      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                        <button type="button" className="btn btn-sm btn-primary" onClick={() => decideItem(it.id, 'CERTIFY')}>Giữ quyền</button>
                        <button type="button" className="btn btn-sm btn-danger" onClick={() => decideItem(it.id, 'REVOKE')}>Thu hồi</button>
                        <button type="button" className="btn btn-sm" onClick={() => decideItem(it.id, 'ESCALATE')}>Chuyển cấp</button>
                      </div>
                    ) : (
                      <span style={{ fontSize: 12, color: '#64748b' }}>Đã chốt</span>
                    )}
                  </td>
                </tr>
              ))}
              {filteredItems.length === 0 && (
                <tr><td colSpan={7} style={{ textAlign: 'center', color: '#64748b', padding: 18 }}>Không có mục rà soát nào khớp bộ lọc.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
