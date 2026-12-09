import React, { useEffect, useState } from 'react';
import { apiFetch, exportTablePdf, exportTableXlsx } from '../api';
import { useVinaPageExport } from '../vinacore-ui';
import { GaugeRing, HorizontalRoleBarChart } from '../components/Charts';

function heatStyle(count, kind) {
  if (!count) return { background: '#f8fafc', color: '#64748b' };
  if (kind === 'CRITICAL') return { background: '#fee2e2', color: '#b91c1c', fontWeight: 800 };
  if (kind === 'HIGH') return { background: '#fef3c7', color: '#b45309', fontWeight: 800 };
  return { background: '#dbeafe', color: '#1d4ed8', fontWeight: 700 };
}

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

  useVinaPageExport({
    title: 'Zero-Trust & SoD Risk Heatmap BI',
    onExportExcel: () => {
      const heatmap = bi?.sodRiskHeatmap || [];
      const zt = bi?.zeroTrustScorecard || {};
      return exportTableXlsx(
        'Zero-Trust Compliance & SoD Risk Heatmap BI theo Đơn vị',
        'SodHeatmapBI',
        ['Mã đơn vị', 'Tên Đơn vị / Kho', 'Cấp', 'Nhân sự', 'CRITICAL', 'HIGH', 'MEDIUM', 'Điểm Rủi ro SoD'],
        heatmap.map((u) => [
          u.unitCode, u.unitName, u.unitType, String(u.usersCount),
          String(u.criticalCount), String(u.highCount), String(u.mediumCount), String(u.riskScore)
        ]),
        'bao-cao-zero-trust-sod-heatmap',
        bi ? `Zero-Trust Score: ${zt.overallZeroTrustScore ?? bi.leastPrivilegeCoveragePct}% · Xung đột SoD: ${bi.activeSodViolationsCount} · Recertification: ${bi.recertificationCompletionPct}%` : ''
      );
    },
    onExportPdf: () => {
      const heatmap = bi?.sodRiskHeatmap || [];
      const zt = bi?.zeroTrustScorecard || {};
      return exportTablePdf(
        'BÁO CÁO ZERO-TRUST & SoD RISK HEATMAP BI (PDPL 2026 / ISO 27001)',
        bi ? `Zero-Trust Score: ${zt.overallZeroTrustScore ?? bi.leastPrivilegeCoveragePct}% | Least-Privilege: ${bi.leastPrivilegeCoveragePct}% | SoD mở: ${bi.activeSodViolationsCount}` : 'Zero-Trust BI Report',
        ['Mã đơn vị', 'Tên Đơn vị / Kho', 'Cấp', 'Nhân sự', 'CRITICAL', 'HIGH', 'MEDIUM', 'Điểm Rủi ro'],
        heatmap.map((u) => [
          u.unitCode, u.unitName, u.unitType, String(u.usersCount),
          String(u.criticalCount), String(u.highCount), String(u.mediumCount), String(u.riskScore)
        ]),
        true,
        'bao-cao-zero-trust-sod-heatmap'
      );
    }
  }, [bi]);

  if (loading && !bi) return <div className="card">Đang tổng hợp báo cáo Zero-Trust &amp; SoD Heatmap BI...</div>;
  if (!bi) return null;

  const zt = bi.zeroTrustScorecard || {};
  const bg = bi.breakGlassSummary || {};

  return (
    <div>
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 className="card-title">Zero-Trust Compliance &amp; SoD Risk Heatmap BI (PDPL 2026 / ISO 27001)</h2>
          <div style={{ fontSize: 12, color: '#475569' }}>
            Đo lường Zero-Trust Posture, Heatmap SoD theo Đơn vị, Break-Glass Khẩn cấp, PII Exposure &amp; Rà soát định kỳ
          </div>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Zero-Trust Score</div>
          <div className="kpi-value" style={{ color: '#0f766e' }}>{zt.overallZeroTrustScore ?? bi.leastPrivilegeCoveragePct}%</div>
          <div className="kpi-sub">PII phân loại: {zt.piiClassifiedPct ?? 100}% · MFA: {zt.mfaCoveragePct ?? 85}%</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Least-Privilege Coverage</div>
          <div className="kpi-value" style={{ color: '#0f766e' }}>{bi.leastPrivilegeCoveragePct}%</div>
          <div className="kpi-sub">Luật ABAC bật: {zt.activeAbacRulesCount ?? 4}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Xung đột SoD đang mở</div>
          <div className="kpi-value" style={{ color: bi.activeSodViolationsCount > 0 ? '#dc2626' : '#059669' }}>
            {bi.activeSodViolationsCount}
          </div>
          <div className="kpi-sub">{bi.criticalSodCount} xung đột mức CRITICAL</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Break-Glass Khẩn cấp</div>
          <div className="kpi-value" style={{ color: (bg.postReviewPending || 0) > 0 ? '#d97706' : '#059669' }}>
            {bg.activeEmergency || 0} / {bg.total || 0}
          </div>
          <div className="kpi-sub">Chờ hậu kiểm: {bg.postReviewPending || 0} · Đã đóng: {bg.auditedClosed || 0}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Toàn vẹn Nhật ký SHA-256</div>
          <div className="kpi-value" style={{ color: bi.auditChain?.valid ? '#059669' : '#dc2626', fontSize: 18 }}>
            {bi.auditChain?.status || 'VALID'}
          </div>
          <div className="kpi-sub">{bi.auditChain?.hashedLogs || 0} bản ghi · Rà soát: {bi.recertificationCompletionPct}%</div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">SoD Risk Heatmap theo Đơn vị &amp; Mức độ Nghiêm trọng</h2>
          <span className="badge badge-slate">CRITICAL ×10 · HIGH ×5 · MEDIUM ×2</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Mã đơn vị</th>
                <th>Tên Đơn vị / Kho</th>
                <th>Cấp</th>
                <th>Nhân sự</th>
                <th style={{ textAlign: 'center' }}>CRITICAL</th>
                <th style={{ textAlign: 'center' }}>HIGH</th>
                <th style={{ textAlign: 'center' }}>MEDIUM</th>
                <th style={{ textAlign: 'center' }}>Điểm Rủi ro SoD</th>
              </tr>
            </thead>
            <tbody>
              {(bi.sodRiskHeatmap || []).map((u) => (
                <tr key={u.unitCode}>
                  <td className="mono" style={{ fontWeight: 700 }}>{u.unitCode}</td>
                  <td>{u.unitName}</td>
                  <td><span className="badge badge-slate">{u.unitType}</span></td>
                  <td>{u.usersCount}</td>
                  <td style={{ textAlign: 'center', ...heatStyle(u.criticalCount, 'CRITICAL') }}>{u.criticalCount}</td>
                  <td style={{ textAlign: 'center', ...heatStyle(u.highCount, 'HIGH') }}>{u.highCount}</td>
                  <td style={{ textAlign: 'center', ...heatStyle(u.mediumCount, 'MEDIUM') }}>{u.mediumCount}</td>
                  <td style={{ textAlign: 'center', fontWeight: 800, color: u.riskScore >= 10 ? '#dc2626' : u.riskScore > 0 ? '#d97706' : '#059669' }}>
                    {u.riskScore}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Chỉ số Zero-Trust &amp; Phân bổ Rủi ro SoD</h2>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-around', marginBottom: 14, flexWrap: 'wrap' }}>
            <GaugeRing label="Zero-Trust Score" pct={zt.overallZeroTrustScore ?? bi.leastPrivilegeCoveragePct} color="#0f766e" />
            <GaugeRing label="MFA Privileged %" pct={zt.mfaCoveragePct ?? 85} color="#059669" />
            <GaugeRing label="Recertification %" pct={bi.recertificationCompletionPct} color="#2563eb" />
          </div>
          <svg viewBox="0 0 460 110" style={{ width: '100%', maxWidth: '100%', height: 'auto', display: 'block' }}>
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
