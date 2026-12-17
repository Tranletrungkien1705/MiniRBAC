import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { apiFetch, exportTablePdf, exportTableXlsx } from '../api';
import { useVinaPageExport, VinaWorkflowMap } from '../vinacore-ui';
import { GaugeRing, HorizontalModuleChart, HorizontalRoleBarChart } from '../components/Charts';

export function DashboardPage({ onNotify }) {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeStepId, setActiveStepId] = useState('b1-scopes');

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

  useVinaPageExport({
    title: 'Tổng quan An ninh Phân quyền',
    onExportExcel: () => {
      const audits = data?.recentAudits || [];
      return exportTableXlsx(
        'Tổng quan An ninh Phân quyền & Nhật ký Kiểm toán Gần nhất',
        'TongQuanAnNinh',
        ['Thời gian', 'Hành động', 'Tác nhân', 'Đối tượng', 'Chi tiết', 'Kết quả'],
        audits.map((a) => [
          new Date(a.createdAt).toLocaleString('vi-VN'),
          a.action,
          a.actor || '',
          a.target || '',
          a.detail || '—',
          a.allowed === true ? 'ALLOW' : a.allowed === false ? 'DENY' : 'INFO'
        ]),
        'tong-quan-an-ninh-rbac',
        data ? `Vai trò: ${data.rolesCount} · Quyền: ${data.permsCount} · Xung đột SoD: ${data.sodViolationsCount} · JIT mở: ${data.activeJitGrants}` : ''
      );
    },
    onExportPdf: () => {
      const audits = data?.recentAudits || [];
      return exportTablePdf(
        'TỔNG QUAN AN NINH PHÂN QUYỀN & NHẬT KÝ KIỂM TOÁN',
        data ? `Vai trò: ${data.rolesCount} | Quyền: ${data.permsCount} | Xung đột SoD: ${data.sodViolationsCount} | Least-Privilege: ${data.leastPrivilegeCoveragePct}%` : 'MiniRBAC Zero-Trust Overview',
        ['Thời gian', 'Hành động', 'Tác nhân', 'Đối tượng', 'Chi tiết', 'Kết quả'],
        audits.map((a) => [
          new Date(a.createdAt).toLocaleString('vi-VN'),
          a.action,
          a.actor || '',
          a.target || '',
          a.detail || '—',
          a.allowed === true ? 'ALLOW' : a.allowed === false ? 'DENY' : 'INFO'
        ]),
        true,
        'tong-quan-an-ninh-rbac'
      );
    }
  }, [data]);

  const workflowSteps = useMemo(() => {
    const d = data || {};
    const sodCount = Number(d.sodViolationsCount || 0);
    const pendingJit = Number(d.pendingJitRequests || 0);
    return [
      {
        id: 'b1-scopes',
        stepNo: 1,
        phase: 'input',
        title: 'Ứng dụng Vệ tinh & Cây Phạm vi Đơn vị',
        subtitle: 'Quản trị cấu trúc Tenant, ứng dụng vệ tinh & cây đơn vị/kho',
        role: 'Quản trị',
        count: d.usersCount ?? 0,
        countLabel: 'nhân sự',
        status: 'ok',
        route: '/masters/scopes'
      },
      {
        id: 'b2-matrix',
        stepNo: 2,
        phase: 'input',
        title: 'Ma trận Vai trò, Quyền & Quy tắc ABAC',
        subtitle: 'Thiết lập cặp quyền RBAC, nhãn PII & ràng buộc ABAC',
        role: 'Bảo mật',
        count: d.grantsCount ?? 0,
        countLabel: 'quyền cấp',
        status: 'ok',
        route: '/matrix'
      },
      {
        id: 'b3-request',
        stepNo: 3,
        phase: 'process',
        title: 'Yêu cầu Cấp quyền Tự phục vụ & Check SoD',
        subtitle: 'Nhân sự gửi phiếu tự phục vụ kèm kiểm tra xung đột SoD tức thì',
        role: 'Nhân viên',
        count: pendingJit,
        countLabel: 'chờ duyệt',
        status: pendingJit > 0 ? 'warn' : 'ok',
        route: '/access-requests',
        passLabel: 'Phê duyệt JIT',
        passRoute: '/masters/assignments',
        failLabel: 'Xử lý SoD',
        failRoute: '/sod-detector'
      },
      {
        id: 'b4-jit',
        stepNo: 4,
        phase: 'approve',
        title: 'Phê duyệt Đa tầng & Quyền JIT Tự hết hạn',
        subtitle: 'Duyệt đa cấp theo phạm vi và tự động thu hồi khi hết hạn JIT',
        role: 'Quản lý',
        count: d.activeJitGrants ?? 0,
        countLabel: 'JIT mở',
        status: 'ok',
        route: '/masters/assignments',
        passLabel: 'Mô phỏng PDP',
        passRoute: '/policy-evaluator',
        failLabel: 'Rà soát Định kỳ',
        failRoute: '/recertification'
      },
      {
        id: 'b5-breakglass',
        stepNo: 5,
        phase: 'approve',
        title: 'Khẩn cấp Break-Glass & Hậu kiểm 24h',
        subtitle: 'Kích hoạt nâng quyền khẩn cấp có ghi nhật ký và hậu kiểm 24h',
        role: 'CISO',
        countLabel: 'SLA 24h',
        status: 'warn',
        route: '/break-glass',
        passLabel: 'Hậu kiểm Audit',
        passRoute: '/audit-logs',
        failLabel: 'Rà soát SoD',
        failRoute: '/sod-detector'
      },
      {
        id: 'b6-pdp',
        stepNo: 6,
        phase: 'finance',
        phaseLabel: '4. Kiểm soát & NĐ 13',
        title: 'Mô phỏng PDP & Kiểm soát Dữ liệu NĐ 13',
        subtitle: 'Mô phỏng quyết định ALLOW/DENY & bảo vệ dữ liệu cá nhân',
        role: 'Kiểm toán',
        count: (Number(d.allowChecks || 0) + Number(d.denyChecks || 0)),
        countLabel: 'lượt PDP',
        status: 'ok',
        route: '/policy-evaluator',
        passLabel: 'Báo cáo Rủi ro',
        passRoute: '/reports',
        failLabel: 'Chính sách ABAC',
        failRoute: '/masters/abac-policies'
      },
      {
        id: 'b7-sod',
        stepNo: 7,
        phase: 'done',
        title: 'Xung đột SoD & Quyền Ngủ đông',
        subtitle: 'Phát hiện xung đột phân tách nhiệm vụ & rà soát quyền ngủ đông',
        role: 'Lãnh đạo',
        count: sodCount,
        countLabel: 'xung đột',
        status: sodCount > 0 ? 'danger' : 'ok',
        route: '/sod-detector'
      }
    ];
  }, [data]);

  if (loading && !data) return <div className="card">Đang tải tổng quan an ninh RBAC...</div>;
  if (!data) return null;

  return (
    <div>
      <VinaWorkflowMap
        title="Luồng Quản trị Truy cập Zero-Trust & IGA (7 Bước)"
        subtitle="Từ Cây Phạm vi & Ma trận ABAC → Yêu cầu Tự phục vụ → Phê duyệt JIT → Break-Glass → Mô phỏng PDP NĐ 13 → Xử lý Xung đột SoD."
        steps={workflowSteps}
        activeStepId={activeStepId}
        onSelectStep={(step) => {
          setActiveStepId(step.id);
          if (step?.route) navigate(step.route);
        }}
      />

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
