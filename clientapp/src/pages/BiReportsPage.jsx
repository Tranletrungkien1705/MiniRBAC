import React, { useEffect, useState } from 'react';
import { apiFetch, downloadBinary } from '../api';
import { GaugeRing, HorizontalRoleBarChart } from '../components/Charts';

export function BiReportsPage({ onNotify }) {
  const [bi, setBi] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/v1/reports/bi');
      setBi(res);
    } catch (err) {
      onNotify?.(err.message, true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  if (loading && !bi) return <div className="card">Đang tổng hợp báo cáo BI An ninh & Tuân thủ...</div>;
  if (!bi) return null;

  return (
    <div>
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 className="card-title">Báo cáo BI An ninh Phân quyền & Tuân thủ Doanh nghiệp (PDPL 2026 / ISO 27001)</h2>
          <div style={{ fontSize: 12, color: '#475569' }}>
            Đo lường Least-Privilege, xung đột SoD, nhân sự vượt quyền và tiến độ rà soát định kỳ
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn btn-outline-teal" onClick={() => downloadBinary('/api/v1/export/rbac.xlsx', 'minirbac-phan-quyen.xlsx')}>Xuất Excel (.xlsx)</button>
          <button type="button" className="btn btn-primary" onClick={() => downloadBinary('/api/v1/export/rbac-matrix.pdf', 'minirbac-audit-matrix.pdf')}>In / Tải PDF</button>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Least-Privilege Coverage</div>
          <div className="kpi-value" style={{ color: '#0f766e' }}>{bi.leastPrivilegeCoveragePct}%</div>
          <div className="kpi-sub">Tỷ lệ nhân sự đạt chuẩn quyền tối thiểu</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Xung đột SoD đang mở</div>
          <div className="kpi-value" style={{ color: bi.activeSodViolationsCount > 0 ? '#dc2626' : '#059669' }}>
            {bi.activeSodViolationsCount}
          </div>
          <div className="kpi-sub">{bi.criticalSodCount} xung đột mức CRITICAL</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Nhân sự Vượt quyền</div>
          <div className="kpi-value" style={{ color: bi.overPrivilegedUsersCount > 0 ? '#d97706' : '#059669' }}>
            {bi.overPrivilegedUsersCount}
          </div>
          <div className="kpi-sub">Giữ &gt;50% quyền hoặc &gt;= 3 vai trò / SoD</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Hoàn tất Recertification</div>
          <div className="kpi-value" style={{ color: '#2563eb' }}>{bi.recertificationCompletionPct}%</div>
          <div className="kpi-sub">Nhân sự giữ PII: {bi.piiHoldersCount} · Ngủ đông &gt;30d: {bi.dormantUsersCount}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Toàn vẹn Nhật ký SHA-256</div>
          <div className="kpi-value" style={{ color: bi.auditChain?.valid ? '#059669' : '#dc2626', fontSize: 18 }}>
            {bi.auditChain?.status || 'VALID'}
          </div>
          <div className="kpi-sub">{bi.auditChain?.hashedLogs || 0} bản ghi đã kiểm chứng chuỗi băm</div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Chỉ số Tuân thủ & Phân bổ Rủi ro SoD</h2>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-around', marginBottom: 14, flexWrap: 'wrap' }}>
            <GaugeRing label="Least-Privilege %" pct={bi.leastPrivilegeCoveragePct} color="#0f766e" />
            <GaugeRing label="Recertification %" pct={bi.recertificationCompletionPct} color="#2563eb" />
          </div>
          <svg viewBox="0 0 460 110" style={{ width: '100%', height: 'auto', display: 'block' }}>
            {(bi.sodBySeverity || []).map((s, idx) => {
              const max = Math.max(1, ...(bi.sodBySeverity || []).map((x) => x.count));
              const w = Math.max(6, (s.count / max) * 260);
              const color = s.severity === 'CRITICAL' ? '#dc2626' : s.severity === 'HIGH' ? '#d97706' : '#2563eb';
              const y = 10 + idx * 30;
              return (
                <g key={s.severity}>
                  <text x={4} y={y + 15} fontSize="11.5" fontWeight="700" fill="#0f172a">{s.severity}</text>
                  <rect x={95} y={y + 4} width={260} height={14} rx="4" fill="#f1f5f9" />
                  <rect x={95} y={y + 4} width={w} height={14} rx="4" fill={color} />
                  <text x={365} y={y + 15} fontSize="11.5" fontWeight="700" fill="#334155">{s.count} vi phạm</text>
                </g>
              );
            })}
          </svg>
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Phân bố Quyền theo Vai trò (Horizontal Bar)</h2>
          </div>
          <HorizontalRoleBarChart items={bi.roleDistribution || []} title="" />
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Danh sách Nhân sự Vượt quyền (Over-Privileged Users)</h2>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Định danh (UserKey)</th>
                <th>Số vai trò</th>
                <th>Danh sách vai trò</th>
                <th>Quyền hiệu lực</th>
                <th>Tỷ lệ bao phủ</th>
                <th>Nguyên nhân cảnh báo</th>
              </tr>
            </thead>
            <tbody>
              {(bi.overPrivilegedUsers || []).map((u) => (
                <tr key={u.userKey}>
                  <td className="mono" style={{ fontWeight: 700 }}>{u.userKey}</td>
                  <td>{u.roleCount}</td>
                  <td>{(u.roles || []).map((r) => <span key={r} className="badge badge-blue" style={{ marginRight: 4 }}>{r}</span>)}</td>
                  <td>{u.effectivePermsCount}</td>
                  <td><span className="badge badge-amber">{u.coverageRatioPct}%</span></td>
                  <td>{u.reason}</td>
                </tr>
              ))}
              {(bi.overPrivilegedUsers || []).length === 0 && (
                <tr><td colSpan={6} style={{ textAlign: 'center', color: '#059669' }}>Không có tài khoản vượt ngưỡng đặc quyền.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
