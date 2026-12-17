import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch, exportTablePdf, exportTableXlsx } from '../api';
import { useVinaPageExport } from '../vinacore-ui';
import {
  ABAC_EFFECT_VI,
  ABAC_OUTCOME_VI,
  DECISION_VI,
  translateReasonCode,
  translateSeverity,
  userOptionLabel
} from '../utils/rbacLabels';

const PRESET_SCENARIOS = [
  {
    label: '1. Đại lý truy cập Lương (Explicit DENY)',
    patch: {
      userKey: 'dealer@minisso.dev',
      simulatedRoleCode: '',
      permissionCode: 'HR.PAYROLL.RUN',
      resourceScope: 'SR_HANOI',
      amountVnd: '120000000',
      hourVn: '14',
      ipAddress: '10.10.2.50',
      resourceOwner: '',
      mfaVerified: true
    }
  },
  {
    label: '2. Mô phỏng gán Duyệt mua hàng (Phát hiện xung đột)',
    patch: {
      userKey: 'nam.vo@vinacore.vn',
      simulatedRoleCode: 'PO_APPROVER',
      permissionCode: 'PO.APPROVE',
      resourceScope: 'WH_BINHDUONG',
      amountVnd: '250000000',
      hourVn: '10',
      ipAddress: '10.10.1.25',
      resourceOwner: 'other@vinacore.vn',
      mfaVerified: true
    }
  },
  {
    label: '3. Tự duyệt đơn hàng (Anti-Self-Approve)',
    patch: {
      userKey: 'sales@minisso.dev',
      simulatedRoleCode: '',
      permissionCode: 'SALES.ORDER.APPROVE',
      resourceScope: 'REG_NORTH',
      amountVnd: '50000000',
      hourVn: '10',
      ipAddress: '10.10.1.12',
      resourceOwner: 'sales@minisso.dev',
      mfaVerified: true
    }
  },
  {
    label: '4. Ngoài giờ Tài chính & Thiếu MFA',
    patch: {
      userKey: 'ketoan@vinacore.vn',
      simulatedRoleCode: '',
      permissionCode: 'FINANCE.PAYMENT.APPROVE',
      resourceScope: 'FIN_HQ',
      amountVnd: '3500000000',
      hourVn: '22',
      ipAddress: '10.10.5.9',
      resourceOwner: 'chi.le@vinacore.vn',
      mfaVerified: false
    }
  }
];

export function PolicyEvaluatorPage({ onNotify }) {
  const [users, setUsers] = useState([]);
  const [roles, setRoles] = useState([]);
  const [perms, setPerms] = useState([]);
  const [scopes, setScopes] = useState([]);
  const [form, setForm] = useState({
    userKey: 'dealer@minisso.dev',
    simulatedRoleCode: '',
    permissionCode: 'HR.PAYROLL.RUN',
    resourceScope: 'SR_HANOI',
    amountVnd: '120000000',
    ipAddress: '10.10.2.50',
    hourVn: '14',
    resourceOwner: '',
    mfaVerified: true,
    dryRun: true
  });
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);

  useVinaPageExport({
    title: 'Mô phỏng Chính sách Truy cập & Thử nghiệm Tình huống',
    onExportExcel: () => {
      if (result) {
        return exportTableXlsx(
          `Kết quả mô phỏng quyền: ${DECISION_VI[result.decision] || result.decision}`,
          'MoPhongQuyen',
          ['Tầng đánh giá', 'Kết quả', 'Chi tiết'],
          (result.steps || []).map((st) => [st.layer, st.passed ? 'Đạt' : 'Chặn', st.detail || '']),
          'mo-phong-chinh-sach-truy-cap',
          `Nhân sự: ${result.userKey} · Quyền: ${result.permission} · Phạm vi: ${form.resourceScope || 'Toàn hệ thống'}`
        );
      }
      return exportTableXlsx(
        'Kịch bản Mô phỏng Chính sách Truy cập (Mẫu thử)',
        'KichBanMoPhong',
        ['Kịch bản', 'Nhân sự', 'Quyền', 'Phạm vi', 'Giá trị (VNĐ)', 'Giờ VN', 'Xác thực 2 lớp'],
        PRESET_SCENARIOS.map((sc) => [
          sc.label, sc.patch.userKey, sc.patch.permissionCode, sc.patch.resourceScope,
          Number(sc.patch.amountVnd || 0).toLocaleString('vi-VN'), `${sc.patch.hourVn}h`, sc.patch.mfaVerified ? 'Có' : 'Không'
        ]),
        'mo-phong-chinh-sach-truy-cap',
        `Ngữ cảnh đang nhập: ${form.userKey} · ${form.permissionCode}`
      );
    },
    onExportPdf: () => {
      if (result) {
        return exportTablePdf(
          `KẾT QUẢ MÔ PHỎNG QUYỀN: ${DECISION_VI[result.decision] || result.decision}`,
          `Nhân sự: ${result.userKey} · Quyền: ${result.permission} · Vai trò hiệu lực: ${(result.effectiveRoles || []).join(', ') || 'Không có'}`,
          ['Tầng đánh giá', 'Kết quả', 'Chi tiết'],
          (result.steps || []).map((st) => [st.layer, st.passed ? 'Đạt' : 'Chặn', st.detail || '']),
          false,
          'mo-phong-chinh-sach-truy-cap'
        );
      }
      return exportTablePdf(
        'KỊCH BẢN MÔ PHỎNG CHÍNH SÁCH TRUY CẬP',
        `Ngữ cảnh hiện tại: ${form.userKey} · Quyền: ${form.permissionCode}`,
        ['Kịch bản', 'Nhân sự', 'Quyền', 'Phạm vi', 'Số tiền (VNĐ)', 'MFA'],
        PRESET_SCENARIOS.map((sc) => [
          sc.label, sc.patch.userKey, sc.patch.permissionCode, sc.patch.resourceScope,
          Number(sc.patch.amountVnd || 0).toLocaleString('vi-VN'), sc.patch.mfaVerified ? 'Có' : 'Không'
        ]),
        true,
        'mo-phong-chinh-sach-truy-cap'
      );
    }
  }, [result, form]);

  useEffect(() => {
    Promise.all([
      apiFetch('/api/v1/users-directory?page=1&pageSize=50'),
      apiFetch('/api/roles'),
      apiFetch('/api/permissions'),
      apiFetch('/api/v1/scopes?page=1&pageSize=50')
    ]).then(([u, r, p, s]) => {
      setUsers(u.items || []);
      setRoles(r.items || []);
      setPerms(p.items || []);
      setScopes(s.items || []);
    }).catch(() => {});
  }, []);

  const evaluate = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        userKey: form.userKey,
        simulatedRoleCode: form.simulatedRoleCode || null,
        permissionCode: form.permissionCode,
        resourceScope: form.resourceScope || null,
        amountVnd: form.amountVnd ? Number(form.amountVnd) : null,
        ipAddress: form.ipAddress || null,
        hourVn: form.hourVn !== '' ? Number(form.hourVn) : null,
        resourceOwner: form.resourceOwner || null,
        mfaVerified: Boolean(form.mfaVerified),
        dryRun: Boolean(form.dryRun)
      };
      const res = await apiFetch('/api/check', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      setResult(res);
    } catch (err) {
      onNotify?.(err.message, true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-header" style={{ marginBottom: 8 }}>
          <h2 className="card-title">Kịch bản Mô phỏng Nhanh</h2>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {PRESET_SCENARIOS.map((sc) => (
            <button
              key={sc.label}
              type="button"
              className="btn btn-sm"
              onClick={() => setForm((prev) => ({ ...prev, ...sc.patch }))}
            >
              {sc.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Trình Mô phỏng &amp; Kiểm tra Chính sách Truy cập</h2>
          </div>

          <form onSubmit={evaluate} className="form-grid">
            <div className="form-field">
              <label>Nhân sự kiểm tra *</label>
              <select
                className="select"
                required
                value={form.userKey}
                onChange={(e) => setForm({ ...form, userKey: e.target.value })}
              >
                <option value="">-- Chọn nhân sự --</option>
                {users.map((u) => (
                  <option key={u.userKey} value={u.userKey}>
                    {userOptionLabel(u)}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label>Vai trò giả lập thêm (tùy chọn)</label>
              <select className="select" value={form.simulatedRoleCode} onChange={(e) => setForm({ ...form, simulatedRoleCode: e.target.value })}>
                <option value="">Giữ nguyên vai trò hiện tại</option>
                {roles.map((r) => <option key={r.code} value={r.code}>+{r.name || r.code}</option>)}
              </select>
            </div>

            <div className="form-field full">
              <label>Quyền chức năng cần kiểm tra *</label>
              <select
                className="select"
                required
                value={form.permissionCode}
                onChange={(e) => setForm({ ...form, permissionCode: e.target.value })}
              >
                <option value="">-- Chọn quyền chức năng --</option>
                {perms.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name || p.code}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label>Phạm vi đơn vị</label>
              <select className="select" value={form.resourceScope} onChange={(e) => setForm({ ...form, resourceScope: e.target.value })}>
                <option value="">Không giới hạn đơn vị</option>
                {scopes.map((s) => <option key={s.unitCode} value={s.unitCode}>{s.unitName || s.unitCode}</option>)}
              </select>
            </div>

            <div className="form-field">
              <label>Giá trị giao dịch (VNĐ)</label>
              <input type="number" className="input" value={form.amountVnd} onChange={(e) => setForm({ ...form, amountVnd: e.target.value })} />
            </div>

            <div className="form-field">
              <label>Giờ thực hiện (VN 0..23)</label>
              <input type="number" min={0} max={23} className="input" value={form.hourVn} onChange={(e) => setForm({ ...form, hourVn: e.target.value })} />
            </div>

            <div className="form-field">
              <label>Địa chỉ IP / Prefix</label>
              <input className="input" value={form.ipAddress} onChange={(e) => setForm({ ...form, ipAddress: e.target.value })} />
            </div>

            <div className="form-field">
              <label>Người tạo bản ghi (Chống tự duyệt)</label>
              <input className="input" value={form.resourceOwner} onChange={(e) => setForm({ ...form, resourceOwner: e.target.value })} placeholder="Để trống hoặc nhập email..." />
            </div>

            <div className="form-field" style={{ justifyContent: 'center', gap: 6 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input type="checkbox" checked={form.mfaVerified} onChange={(e) => setForm({ ...form, mfaVerified: e.target.checked })} />
                Đã xác thực MFA
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input type="checkbox" checked={form.dryRun} onChange={(e) => setForm({ ...form, dryRun: e.target.checked })} />
                Chế độ chạy thử (không lưu vào nhật ký)
              </label>
            </div>

            <div className="form-field full">
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? 'Đang mô phỏng 5 tầng...' : 'Chạy Mô phỏng & Giải trình Chính sách'}
              </button>
            </div>
          </form>
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Kết quả &amp; Cây Giải trình Quyết định 5 Tầng</h2>
            {result?.traceId && <span className="badge badge-slate mono">{result.traceId}</span>}
          </div>

          {!result ? (
            <div style={{ color: '#64748b' }}>
              Chọn kịch bản mẫu hoặc nhập ngữ cảnh bên trái và nhấn "Chạy Mô phỏng" để xem đầy đủ cây giải trình RBAC + Hierarchy + Scope + ABAC + SoD.
            </div>
          ) : (
            <div>
              <div style={{
                padding: 14,
                borderRadius: 9,
                marginBottom: 14,
                background: result.allowed ? '#ecfdf5' : '#fef2f2',
                border: `1px solid ${result.allowed ? '#a7f3d0' : '#fecaca'}`
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                  <div style={{ fontSize: 18, fontWeight: 800, color: result.allowed ? '#059669' : '#dc2626' }}>
                    {result.decisionVi || DECISION_VI[result.decision] || result.decision} — {result.reasonVi || translateReasonCode(result.reasonCode)}
                  </div>
                  {result.dryRun && <span className="badge badge-blue">Chạy thử không lưu vết</span>}
                </div>
                <div style={{ fontSize: 12.5, marginTop: 4 }}>
                  <strong>Nhân sự:</strong> {users.find((u) => u.userKey === result.userKey)?.fullName || result.userKey} · <strong>Quyền:</strong> {perms.find((p) => p.code === result.permission)?.name || result.permission}
                </div>
                <div style={{ fontSize: 12, marginTop: 4 }}>
                  <strong>Vai trò hiệu lực:</strong> {(result.effectiveRoles || []).map((rc) => roles.find((r) => r.code === rc)?.name || rc).join(', ') || 'Không có'}
                </div>
                {(result.obligationsVi?.length > 0 || result.obligations?.length > 0) && (
                  <div style={{ fontSize: 12, marginTop: 4, color: '#b45309' }}>
                    <strong>Yêu cầu bảo vệ dữ liệu:</strong> {(result.obligationsVi || result.obligations).join(', ')}
                  </div>
                )}
              </div>

              <div style={{ fontWeight: 700, marginBottom: 8 }}>Chuỗi đánh giá từng tầng:</div>
              {(result.steps || []).map((st, idx) => (
                <div key={idx} style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  padding: '8px 10px',
                  borderRadius: 7,
                  border: '1px solid #e2e8f0',
                  marginBottom: 6,
                  background: '#f8fafc'
                }}>
                  <span className={`badge ${st.passed ? 'badge-green' : 'badge-red'}`}>
                    {st.passed ? 'Đạt' : 'Chặn'}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 12.5 }}>{st.layer}</div>
                    <div style={{ fontSize: 12, color: '#475569' }}>{st.detail}</div>
                  </div>
                </div>
              ))}

              {result.matchedAbacRules?.length > 0 && (
                <div style={{ marginTop: 12 }}>
                  <div style={{ fontWeight: 700, marginBottom: 6 }}>Quy tắc điều kiện ngữ cảnh đã đối chiếu ({result.matchedAbacRules.length}):</div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {result.matchedAbacRules.map((r, i) => (
                      <span key={i} className={`badge ${r.outcome === 'PASSED' ? 'badge-green' : 'badge-red'}`}>
                        {r.policyName || r.policyCode} [{ABAC_EFFECT_VI[r.effect] || r.effect}] → {ABAC_OUTCOME_VI[r.outcome] || r.outcome}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {result.sodWarnings?.length > 0 && (
                <div style={{ marginTop: 12 }}>
                  <div style={{ fontWeight: 700, color: '#dc2626', marginBottom: 6 }}>
                    Cảnh báo Xung đột phân tách nhiệm vụ ({result.sodWarnings.length}):
                  </div>
                  {result.sodWarnings.map((w, i) => (
                    <div key={i} className="badge badge-red" style={{ display: 'block', marginBottom: 4, padding: 8, whiteSpace: 'normal' }}>
                      [{w.severityVi || translateSeverity(w.severity)}] {w.ruleName || w.ruleCode}: {w.leftName || w.leftCode} xung đột với {w.rightName || w.rightCode}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
