import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch, exportTablePdf, exportTableXlsx } from '../api';
import { useVinaPageExport } from '../vinacore-ui';
import {
  subscribeRbacRealtime,
  translateEnforcement,
  translateSeverity
} from '../utils/rbacLabels';

export function SodDetectorPage({ onNotify }) {
  const [scan, setScan] = useState(null);
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [sevFilter, setSevFilter] = useState('');

  const runScan = async () => {
    setLoading(true);
    try {
      const [res, rRes] = await Promise.all([
        apiFetch(`/api/v1/sod-violations/scan?_t=${Date.now()}`, { cache: 'no-store' }),
        apiFetch('/api/roles').catch(() => ({ items: [] }))
      ]);
      setScan(res);
      setRoles(rRes?.items || []);
    } catch (err) {
      onNotify?.(err.message, true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runScan();
    return subscribeRbacRealtime((evt) => {
      if (!evt?.type || evt.type.startsWith('assignment') || evt.type.startsWith('matrix') || evt.type === 'broadcast') {
        runScan();
      }
    });
  }, []);

  const roleNameMap = useMemo(() => {
    const m = {};
    for (const r of roles) m[r.code] = r.name || r.code;
    return m;
  }, [roles]);

  const unassignRole = async (userKey, roleCode) => {
    const rLabel = roleNameMap[roleCode] || roleCode;
    if (!window.confirm(`Gỡ vai trò "${rLabel}" khỏi ${userKey} để xử lý xung đột phân tách nhiệm vụ?`)) return;
    try {
      await apiFetch(`/api/users/${encodeURIComponent(userKey)}/unassign`, {
        method: 'POST',
        body: JSON.stringify({ roleCode })
      });
      onNotify?.(`Đã gỡ vai trò "${rLabel}" khỏi ${userKey}`);
      await runScan();
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  const items = (scan?.items || []).filter((v) => {
    if (sevFilter && v.severity !== sevFilter) return false;
    const term = q.trim().toLowerCase();
    if (term && !`${v.fullName} ${v.userKey} ${v.ruleName} ${v.ruleCode} ${v.leftName || v.leftCode} ${v.rightName || v.rightCode}`.toLowerCase().includes(term)) return false;
    return true;
  });

  useVinaPageExport({
    title: 'Phát hiện Xung đột Quyền (SoD)',
    onExportExcel: () => exportTableXlsx(
      'Danh sách Xung đột Phân tách Nhiệm vụ',
      'XungDotSoD',
      ['Họ tên', 'Tài khoản', 'Quy tắc kiểm soát', 'Cặp quyền/vai trò xung đột', 'Mức độ', 'Biện pháp xử lý', 'Vai trò đang giữ', 'Biện pháp khắc phục'],
      items.map((v) => [
        v.fullName, v.userKey, v.ruleName, `${v.leftName || v.leftCode} xung đột với ${v.rightName || v.rightCode}`,
        v.severityVi || translateSeverity(v.severity), v.enforcementVi || translateEnforcement(v.enforcementMode),
        (v.userRoles || []).map((rc) => roleNameMap[rc] || rc).join(', '), v.mitigationNote || 'Tách vai trò độc lập'
      ]),
      'phat-hien-xung-dot-sod',
      scan ? `Tổng xung đột: ${scan.totalViolations} · Nghiêm trọng: ${scan.criticalCount} · Nhân sự ảnh hưởng: ${scan.affectedUsers}` : ''
    ),
    onExportPdf: () => exportTablePdf(
      'BÁO CÁO PHÁT HIỆN XUNG ĐỘT PHÂN TÁCH NHIỆM VỤ',
      scan ? `Tổng ${scan.totalViolations} xung đột (Nghiêm trọng: ${scan.criticalCount}) trên ${scan.affectedUsers} nhân sự` : 'Phát hiện xung đột phân tách nhiệm vụ',
      ['Nhân sự', 'Quy tắc kiểm soát', 'Cặp xung đột', 'Mức độ', 'Biện pháp xử lý', 'Vai trò đang giữ'],
      items.map((v) => [
        `${v.fullName} (${v.userKey})`, v.ruleName, `${v.leftName || v.leftCode} vs ${v.rightName || v.rightCode}`,
        v.severityVi || translateSeverity(v.severity), v.enforcementVi || translateEnforcement(v.enforcementMode),
        (v.userRoles || []).map((rc) => roleNameMap[rc] || rc).join(', ')
      ]),
      true,
      'phat-hien-xung-dot-sod'
    )
  }, [scan, items, roleNameMap]);

  return (
    <div>
      {scan && (
        <div className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-label">Tổng xung đột đang mở</div>
            <div className="kpi-value" style={{ color: scan.totalViolations > 0 ? '#dc2626' : '#059669' }}>{scan.totalViolations}</div>
            <div className="kpi-sub">Trên {scan.affectedUsers} nhân sự bị ảnh hưởng</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Mức Nghiêm trọng</div>
            <div className="kpi-value" style={{ color: '#dc2626' }}>{scan.criticalCount}</div>
            <div className="kpi-sub">Cần tách bạch hoặc kiểm soát bù đắp ngay</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Mức Cao / Trung bình</div>
            <div className="kpi-value" style={{ color: '#d97706' }}>{scan.highCount} / {scan.mediumCount}</div>
            <div className="kpi-sub">Theo dõi kiểm toán định kỳ</div>
          </div>
        </div>
      )}

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Bộ Phát hiện Xung đột Phân tách Nhiệm vụ (SoD)</h2>
          <div style={{ display: 'flex', gap: 8 }}>
            <Link to="/masters/sod-rules" className="btn btn-sm">Cấu hình Quy tắc SoD</Link>
            <button type="button" className="btn btn-primary btn-sm" onClick={runScan} disabled={loading}>
              {loading ? 'Đang quét...' : 'Quét lại toàn Tổ chức'}
            </button>
          </div>
        </div>

        <div className="toolbar">
          <div className="toolbar-left">
            <input
              type="text"
              className="input"
              style={{ minWidth: 250 }}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Lọc nhân sự, tên quy tắc, quyền xung đột..."
            />
            <select className="select" value={sevFilter} onChange={(e) => setSevFilter(e.target.value)}>
              <option value="">Tất cả mức độ</option>
              <option value="CRITICAL">Nghiêm trọng</option>
              <option value="HIGH">Cao</option>
              <option value="MEDIUM">Trung bình</option>
            </select>
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Nhân sự</th>
                <th>Quy tắc kiểm soát</th>
                <th>Cặp quyền / vai trò xung đột</th>
                <th>Mức độ</th>
                <th>Biện pháp áp dụng</th>
                <th>Vai trò đang giữ</th>
                <th>Biện pháp khắc phục</th>
              </tr>
            </thead>
            <tbody>
              {items.map((v, i) => (
                <tr key={`${v.userKey}-${v.ruleCode}-${i}`}>
                  <td>
                    <div style={{ fontWeight: 700 }}>{v.fullName}</div>
                    <div style={{ fontSize: 11.5, color: '#64748b' }}>{v.userKey}</div>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{v.ruleName}</div>
                    <div style={{ fontSize: 11.5, color: '#64748b' }}>{v.complianceRef}</div>
                  </td>
                  <td>
                    <span className="badge badge-red">{v.leftName || v.leftCode}</span> <strong>xung đột với</strong> <span className="badge badge-red">{v.rightName || v.rightCode}</span>
                  </td>
                  <td>
                    <span className={`badge ${v.severity === 'CRITICAL' ? 'badge-red' : v.severity === 'HIGH' ? 'badge-amber' : 'badge-blue'}`}>
                      {v.severityVi || translateSeverity(v.severity)}
                    </span>
                  </td>
                  <td><span className="badge badge-slate">{v.enforcementVi || translateEnforcement(v.enforcementMode)}</span></td>
                  <td>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {v.userRoles.map((rc) => {
                        const rLabel = roleNameMap[rc] || rc;
                        return (
                          <button
                            key={rc}
                            type="button"
                            className="btn btn-sm btn-danger"
                            title={`Gỡ vai trò "${rLabel}" khỏi ${v.userKey}`}
                            onClick={() => unassignRole(v.userKey, rc)}
                          >
                            {rLabel} ✕
                          </button>
                        );
                      })}
                    </div>
                  </td>
                  <td style={{ fontSize: 12, color: '#334155', maxWidth: 260 }}>{v.mitigationNote || 'Tách vai trò độc lập'}</td>
                </tr>
              ))}
              {items.length === 0 && (
                <tr><td colSpan={7} style={{ textAlign: 'center', color: '#059669', fontWeight: 600 }}>Không phát hiện xung đột phân tách nhiệm vụ nào khớp bộ lọc.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
