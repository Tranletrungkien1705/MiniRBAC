import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../api';
import { GaugeRing, HorizontalModuleChart, HorizontalRoleBarChart } from '../components/Charts';

export function DashboardPage({ onNotify }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/dashboard');
      setData(res);
    } catch (err) {
      onNotify?.(err.message, true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  if (loading && !data) return <div className="card">Đang tải tổng quan an ninh RBAC...</div>;
  if (!data) return null;

  return (
    <div>
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Vai trò / Quyền</div>
          <div className="kpi-value">{data.rolesCount} / {data.permsCount}</div>
          <div className="kpi-sub">{data.grantsCount} cặp quyền được cấp</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Nhân sự hiệu lực</div>
          <div className="kpi-value">{data.usersCount}</div>
          <div className="kpi-sub">{data.assignmentsCount} gán vai trò đang mở</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Xung đột SoD</div>
          <div className="kpi-value" style={{ color: data.sodViolationsCount > 0 ? '#dc2626' : '#059669' }}>
            {data.sodViolationsCount}
          </div>
          <div className="kpi-sub">
            <Link to="/sod-detector" style={{ color: '#0f766e', fontWeight: 600 }}>Xem & xử lý ngay →</Link>
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Yêu cầu JIT</div>
          <div className="kpi-value">{data.pendingJitRequests} chờ · {data.activeJitGrants} hiệu lực</div>
          <div className="kpi-sub">
            <Link to="/access-requests" style={{ color: '#0f766e', fontWeight: 600 }}>Luồng phê duyệt JIT →</Link>
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Kiểm tra Chính sách</div>
          <div className="kpi-value">{data.allowChecks} / {data.denyChecks}</div>
          <div className="kpi-sub">ALLOW / DENY trong nhật ký</div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Phân bố Quyền & Nhân sự theo Vai trò</h2>
            <Link to="/masters/roles" className="btn btn-sm">Quản trị Vai trò</Link>
          </div>
          <HorizontalRoleBarChart items={data.roleCoverage || []} title="" />
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="card-title">Chỉ số Tuân thủ & Phân hệ Quyền</h2>
            <Link to="/reports" className="btn btn-sm">Báo cáo BI chi tiết</Link>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-around', marginBottom: 12, flexWrap: 'wrap' }}>
            <GaugeRing label="Least-Privilege" pct={data.leastPrivilegeCoveragePct} color="#0f766e" />
            <GaugeRing label="Recertification Quý" pct={data.recertificationCompletionPct} color="#2563eb" />
          </div>
          <HorizontalModuleChart items={data.byModule || []} />
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Nhật ký Kiểm toán gần nhất (Bất biến SHA-256)</h2>
          <Link to="/audit-logs" className="btn btn-sm">Xem toàn bộ Nhật ký</Link>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Thời gian</th>
                <th>Hành động</th>
                <th>Tác nhân</th>
                <th>Đối tượng</th>
                <th>Chi tiết</th>
                <th>Kết quả</th>
              </tr>
            </thead>
            <tbody>
              {(data.recentAudits || []).map((a) => (
                <tr key={a.id}>
                  <td className="mono">{new Date(a.createdAt).toLocaleString('vi-VN')}</td>
                  <td><span className="badge badge-slate">{a.action}</span></td>
                  <td>{a.actor}</td>
                  <td className="mono">{a.target}</td>
                  <td>{a.detail || '—'}</td>
                  <td>
                    {a.allowed === true ? <span className="badge badge-green">ALLOW</span>
                      : a.allowed === false ? <span className="badge badge-red">DENY</span>
                        : <span className="badge badge-slate">INFO</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
