import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch, exportTablePdf, exportTableXlsx } from '../api';
import { useVinaPageExport } from '../vinacore-ui';

export function SodDetectorPage({ onNotify }) {
  const [scan, setScan] = useState(null);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [sevFilter, setSevFilter] = useState('');

  const runScan = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/v1/sod-violations/scan');
      setScan(res);
    } catch (err) {
      onNotify?.(err.message, true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { runScan(); }, []);

  const unassignRole = async (userKey, roleCode) => {
    if (!window.confirm(`Gỡ vai trò ${roleCode} khỏi ${userKey} để xử lý xung đột SoD?`)) return;
    try {
      await apiFetch(`/api/users/${encodeURIComponent(userKey)}/unassign`, {
        method: 'POST',
        body: JSON.stringify({ roleCode })
      });
      onNotify?.(`Đã gỡ ${roleCode} khỏi ${userKey}`);
      await runScan();
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  const items = (scan?.items || []).filter((v) => {
    if (sevFilter && v.severity !== sevFilter) return false;
    const term = q.trim().toLowerCase();
    if (term && !v.userKey.toLowerCase().includes(term) && !v.ruleCode.toLowerCase().includes(term) && !v.leftCode.toLowerCase().includes(term) && !v.rightCode.toLowerCase().includes(term)) return false;
    return true;
  });

  useVinaPageExport({
    title: 'Phát hiện Xung đột Quyền (SoD)',
    onExportExcel: () => exportTableXlsx(
      'Danh sách Xung đột Phân tách Nhiệm vụ (SoD Violations)',
      'XungDotSoD',
      ['Họ tên', 'UserKey', 'Mã quy tắc', 'Tên quy tắc SoD', 'Cặp quyền xung đột', 'Mức độ', 'Chế độ', 'Vai trò đang giữ', 'Biện pháp khắc phục'],
      items.map((v) => [
        v.fullName, v.userKey, v.ruleCode, v.ruleName, `${v.leftCode} vs ${v.rightCode}`,
        v.severity, v.enforcementMode, (v.userRoles || []).join(', '), v.mitigationNote || 'Tách vai trò độc lập'
      ]),
      'phat-hien-xung-dot-sod',
      scan ? `Tổng xung đột: ${scan.totalViolations} · CRITICAL: ${scan.criticalCount} · Nhân sự ảnh hưởng: ${scan.affectedUsers}` : ''
    ),
    onExportPdf: () => exportTablePdf(
      'BÁO CÁO PHÁT HIỆN XUNG ĐỘT PHÂN TÁCH NHIỆM VỤ (SoD)',
      scan ? `Tổng ${scan.totalViolations} xung đột (CRITICAL: ${scan.criticalCount}) trên ${scan.affectedUsers} nhân sự` : 'Segregation of Duties Detector',
      ['Nhân sự', 'Quy tắc SoD', 'Cặp quyền xung đột', 'Mức độ', 'Chế độ', 'Vai trò giữ'],
      items.map((v) => [
        `${v.fullName} (${v.userKey})`, `${v.ruleCode}: ${v.ruleName}`, `${v.leftCode} / ${v.rightCode}`,
        v.severity, v.enforcementMode, (v.userRoles || []).join(', ')
      ]),
      true,
      'phat-hien-xung-dot-sod'
    )
  }, [scan, items]);

  return (
    <div>
      {scan && (
        <div className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-label">Tổng xung đột SoD đang mở</div>
            <div className="kpi-value" style={{ color: scan.totalViolations > 0 ? '#dc2626' : '#059669' }}>{scan.totalViolations}</div>
            <div className="kpi-sub">Trên {scan.affectedUsers} nhân sự bị ảnh hưởng</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Mức CRITICAL</div>
            <div className="kpi-value" style={{ color: '#dc2626' }}>{scan.criticalCount}</div>
            <div className="kpi-sub">Cần tách bạch hoặc kiểm soát bù đắp ngay</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Mức HIGH / MEDIUM</div>
            <div className="kpi-value" style={{ color: '#d97706' }}>{scan.highCount} / {scan.mediumCount}</div>
            <div className="kpi-sub">Theo dõi kiểm toán định kỳ</div>
          </div>
        </div>
      )}

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Bộ Phát hiện Xung đột Quyền Độc hại (Segregation of Duties Detector)</h2>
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
              placeholder="Lọc nhân sự, mã quy tắc, cặp quyền..."
            />
            <select className="select" value={sevFilter} onChange={(e) => setSevFilter(e.target.value)}>
              <option value="">Tất cả mức độ</option>
              <option value="CRITICAL">CRITICAL</option>
              <option value="HIGH">HIGH</option>
              <option value="MEDIUM">MEDIUM</option>
            </select>
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Nhân sự</th>
                <th>Quy tắc SoD</th>
                <th>Cặp quyền xung đột</th>
                <th>Mức độ</th>
                <th>Chế độ</th>
                <th>Vai trò đang giữ</th>
                <th>Biện pháp khắc phục</th>
              </tr>
            </thead>
            <tbody>
              {items.map((v, i) => (
                <tr key={`${v.userKey}-${v.ruleCode}-${i}`}>
                  <td>
                    <div style={{ fontWeight: 700 }}>{v.fullName}</div>
                    <div className="mono" style={{ fontSize: 11, color: '#64748b' }}>{v.userKey}</div>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{v.ruleName}</div>
                    <div className="mono" style={{ fontSize: 11 }}>{v.ruleCode} · {v.complianceRef}</div>
                  </td>
                  <td className="mono">
                    <span className="badge badge-red">{v.leftCode}</span> ⚔ <span className="badge badge-red">{v.rightCode}</span>
                  </td>
                  <td>
                    <span className={`badge ${v.severity === 'CRITICAL' ? 'badge-red' : v.severity === 'HIGH' ? 'badge-amber' : 'badge-blue'}`}>
                      {v.severity}
                    </span>
                  </td>
                  <td><span className="badge badge-slate">{v.enforcementMode}</span></td>
                  <td>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {v.userRoles.map((rc) => (
                        <button
                          key={rc}
                          type="button"
                          className="btn btn-sm btn-danger"
                          title={`Gỡ vai trò ${rc} khỏi ${v.userKey}`}
                          onClick={() => unassignRole(v.userKey, rc)}
                        >
                          {rc} ✕
                        </button>
                      ))}
                    </div>
                  </td>
                  <td style={{ fontSize: 12, color: '#334155', maxWidth: 260 }}>{v.mitigationNote || 'Tách vai trò độc lập'}</td>
                </tr>
              ))}
              {items.length === 0 && (
                <tr><td colSpan={7} style={{ textAlign: 'center', color: '#059669', fontWeight: 600 }}>Không phát hiện xung đột SoD nào khớp bộ lọc.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
