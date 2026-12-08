import React, { useEffect, useState } from 'react';
import { apiFetch, downloadBinary } from '../api';

export function PolicyEvaluatorPage({ onNotify }) {
  const [users, setUsers] = useState([]);
  const [perms, setPerms] = useState([]);
  const [scopes, setScopes] = useState([]);
  const [form, setForm] = useState({
    userKey: 'dealer@minisso.dev',
    permissionCode: 'HR.PAYROLL.RUN',
    resourceScope: 'SR_HANOI',
    amountVnd: '120000000',
    ipAddress: '10.10.2.50',
    hourVn: '14',
    resourceOwner: '',
    mfaVerified: true
  });
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([
      apiFetch('/api/v1/users-directory?page=1&pageSize=50'),
      apiFetch('/api/permissions'),
      apiFetch('/api/v1/scopes?page=1&pageSize=50')
    ]).then(([u, p, s]) => {
      setUsers(u.items || []);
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
        permissionCode: form.permissionCode,
        resourceScope: form.resourceScope || null,
        amountVnd: form.amountVnd ? Number(form.amountVnd) : null,
        ipAddress: form.ipAddress || null,
        hourVn: form.hourVn !== '' ? Number(form.hourVn) : null,
        resourceOwner: form.resourceOwner || null,
        mfaVerified: Boolean(form.mfaVerified)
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
    <div className="grid-2">
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Bộ Kiểm tra & Đánh giá Chính sách (`POST /api/check`)</h2>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="btn btn-outline-teal btn-sm" onClick={() => downloadBinary('/api/v1/export/rbac.xlsx', 'minirbac-phan-quyen.xlsx')}>Xuất Excel</button>
            <button type="button" className="btn btn-outline-teal btn-sm" onClick={() => downloadBinary('/api/v1/export/rbac-matrix.pdf', 'minirbac-audit-matrix.pdf')}>In PDF</button>
          </div>
        </div>

        <form onSubmit={evaluate} className="form-grid">
          <div className="form-field full">
            <label>Chủ thể (UserKey)</label>
            <input
              className="input"
              list="eval-users"
              required
              value={form.userKey}
              onChange={(e) => setForm({ ...form, userKey: e.target.value })}
            />
            <datalist id="eval-users">
              {users.map((u) => <option key={u.userKey} value={u.userKey}>{u.fullName}</option>)}
            </datalist>
          </div>

          <div className="form-field full">
            <label>Mã quyền cần kiểm tra</label>
            <input
              className="input"
              list="eval-perms"
              required
              value={form.permissionCode}
              onChange={(e) => setForm({ ...form, permissionCode: e.target.value })}
            />
            <datalist id="eval-perms">
              {perms.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
            </datalist>
          </div>

          <div className="form-field">
            <label>Phạm vi tài nguyên (Scope)</label>
            <select className="select" value={form.resourceScope} onChange={(e) => setForm({ ...form, resourceScope: e.target.value })}>
              <option value="">Không chỉ định</option>
              {scopes.map((s) => <option key={s.unitCode} value={s.unitCode}>{s.unitCode} — {s.unitName}</option>)}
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
            <label>Địa chỉ IP</label>
            <input className="input" value={form.ipAddress} onChange={(e) => setForm({ ...form, ipAddress: e.target.value })} />
          </div>

          <div className="form-field">
            <label>Người tạo bản ghi (Chống tự duyệt)</label>
            <input className="input" value={form.resourceOwner} onChange={(e) => setForm({ ...form, resourceOwner: e.target.value })} placeholder="Để trống hoặc nhập email..." />
          </div>

          <div className="form-field" style={{ justifyContent: 'center' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 14 }}>
              <input type="checkbox" checked={form.mfaVerified} onChange={(e) => setForm({ ...form, mfaVerified: e.target.checked })} />
              Đã xác thực MFA
            </label>
          </div>

          <div className="form-field full">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Đang đánh giá 5 tầng...' : 'Chạy Đánh giá Chính sách'}
            </button>
          </div>
        </form>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Kết quả & Cây Giải trình 5 Tầng</h2>
        </div>

        {!result ? (
          <div style={{ color: '#64748b' }}>Nhập ngữ cảnh bên trái và nhấn "Chạy Đánh giá Chính sách" để kiểm tra RBAC + Hierarchy + Scope + ABAC + SoD.</div>
        ) : (
          <div>
            <div style={{
              padding: 14,
              borderRadius: 9,
              marginBottom: 14,
              background: result.allowed ? '#ecfdf5' : '#fef2f2',
              border: `1px solid ${result.allowed ? '#a7f3d0' : '#fecaca'}`
            }}>
              <div style={{ fontSize: 18, fontWeight: 800, color: result.allowed ? '#059669' : '#dc2626' }}>
                {result.decision} ({result.reasonCode})
              </div>
              <div style={{ fontSize: 12.5, marginTop: 4 }}>
                <strong>Chủ thể:</strong> {result.userKey} · <strong>Quyền:</strong> <span className="mono">{result.permission}</span>
              </div>
              <div style={{ fontSize: 12, marginTop: 4 }}>
                <strong>Vai trò hiệu lực:</strong> {(result.effectiveRoles || []).join(', ') || 'Không có'}
              </div>
              {result.obligations?.length > 0 && (
                <div style={{ fontSize: 12, marginTop: 4, color: '#b45309' }}>
                  <strong>Obligations (PII):</strong> {result.obligations.join(', ')}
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
                  {st.passed ? 'PASS' : 'FAIL'}
                </span>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 12.5 }}>{st.layer}</div>
                  <div style={{ fontSize: 12, color: '#475569' }}>{st.detail}</div>
                </div>
              </div>
            ))}

            {result.sodWarnings?.length > 0 && (
              <div style={{ marginTop: 12 }}>
                <div style={{ fontWeight: 700, color: '#dc2626', marginBottom: 6 }}>
                  Cảnh báo Xung đột SoD đang tồn tại trên {result.userKey}:
                </div>
                {result.sodWarnings.map((w, i) => (
                  <div key={i} className="badge badge-red" style={{ display: 'block', marginBottom: 4, padding: 6 }}>
                    [{w.severity}] {w.ruleCode}: {w.leftCode} ⚔ {w.rightCode}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
