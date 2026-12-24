import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiFetch, exportTablePdf, exportTableXlsx, slugifyFileName } from '../api';
import { useVinaPageExport } from '../vinacore-ui';
import {
  translateActionVerb,
  translateAuditAction,
  translateAuditResult,
  translateEmploymentType,
  translateEnforcement,
  translateJitStatus,
  translateModule,
  translatePiiClass,
  translateRoleType,
  translateSeverity,
  translateSodSummaryEntry,
  translateUnitType,
  translateUserStatus
} from '../utils/rbacLabels';

const STATUS_BADGE = {
  Requested: 'badge-blue',
  ManagerApproved: 'badge-amber',
  SecurityApproved: 'badge-teal',
  Provisioned: 'badge-green',
  AutoRevoked: 'badge-slate',
  Rejected: 'badge-red'
};

const STATUS_LABEL = {
  Requested: 'Chờ Quản lý duyệt',
  ManagerApproved: 'Quản lý đã duyệt · Chờ Bảo mật',
  SecurityApproved: 'Bảo mật đã duyệt · Chờ cấp quyền',
  Provisioned: 'Đang hiệu lực tạm thời',
  AutoRevoked: 'Đã tự thu hồi / Hết hạn',
  Rejected: 'Đã từ chối'
};

const WORKFLOW_STEPS = [
  { key: 'Requested', title: '1. Khởi tạo yêu cầu', desc: 'Kiểm tra xung đột & gửi duyệt' },
  { key: 'ManagerApproved', title: '2. Quản lý phê duyệt', desc: 'Xác nhận nhu cầu công việc' },
  { key: 'SecurityApproved', title: '3. Bảo mật phê duyệt', desc: 'Thẩm định rủi ro & xung đột' },
  { key: 'Provisioned', title: '4. Cấp quyền tạm thời', desc: 'Kích hoạt quyền có thời hạn' },
  { key: 'AutoRevoked', title: '5. Thu hồi tự động', desc: 'Đóng quyền khi hết thời hạn' }
];

const STEP_INDEX = {
  Requested: 0,
  ManagerApproved: 1,
  SecurityApproved: 2,
  Provisioned: 3,
  AutoRevoked: 4
};

function fmtDate(v) {
  return v ? new Date(v).toLocaleString('vi-VN') : '—';
}

function fmtMoney(v) {
  if (v === null || v === undefined || v === '') return 'Không giới hạn';
  return `${Number(v).toLocaleString('vi-VN')} ₫`;
}

function riskBadgeClass(val) {
  const s = String(val || '').toUpperCase();
  if (['CRITICAL', 'SENSITIVE_PII', 'FINANCIAL_CRITICAL', 'HARD_BLOCK', 'DENY', 'SUSPENDED', 'OFFBOARDED', 'REVOKED'].includes(s)) {
    return 'badge-red';
  }
  if (['HIGH', 'BASIC_PII', 'REQUIRE_MITIGATION', 'ON_LEAVE'].includes(s)) {
    return 'badge-amber';
  }
  if (['ACTIVE', 'LOW', 'ALLOW', 'PUBLIC'].includes(s)) {
    return 'badge-green';
  }
  return 'badge-blue';
}

function formatDurationMs(ms) {
  if (ms <= 0) return '00:00:00';
  const totalSec = Math.floor(ms / 1000);
  const days = Math.floor(totalSec / 86400);
  const hrs = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const hh = String(hrs).padStart(2, '0');
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return days > 0 ? `${days}d ${hh}:${mm}:${ss}` : `${hh}:${mm}:${ss}`;
}

async function fetchAccessRequestByParam(rawId) {
  const needle = String(rawId || '').trim();
  if (!needle) return null;
  const isNumeric = /^\d+$/.test(needle);
  const firstQs = new URLSearchParams({ page: '1', pageSize: '50' });
  if (!isNumeric) firstQs.set('q', needle);

  const first = await apiFetch(`/api/v1/access-requests?${firstQs}`);
  const match = (list) => (list || []).find(
    (item) => String(item.id) === needle || String(item.requestNo || '').toUpperCase() === needle.toUpperCase()
  );

  let found = match(first?.items);
  if (found) return found;

  const totalPages = Math.min(Number(first?.totalPages) || 1, 20);
  for (let p = 2; p <= totalPages; p += 1) {
    const qs = new URLSearchParams({ page: String(p), pageSize: '50' });
    if (!isNumeric) qs.set('q', needle);
    const res = await apiFetch(`/api/v1/access-requests?${qs}`);
    found = match(res?.items);
    if (found) return found;
  }
  return null;
}

export function AccessRequestDetailPage({ onNotify }) {
  const { id } = useParams();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [request, setRequest] = useState(null);
  const [targetUser, setTargetUser] = useState(null);
  const [requesterUser, setRequesterUser] = useState(null);
  const [currentOrg, setCurrentOrg] = useState(null);
  const [scopeUnit, setScopeUnit] = useState(null);
  const [roleDetail, setRoleDetail] = useState(null);
  const [allRoles, setAllRoles] = useState([]);
  const [matrix, setMatrix] = useState({ permissions: [], grants: [] });
  const [sodRules, setSodRules] = useState([]);
  const [sodViolations, setSodViolations] = useState([]);
  const [audits, setAudits] = useState([]);

  const [permQuery, setPermQuery] = useState('');
  const [permModule, setPermModule] = useState('');
  const [actionComment, setActionComment] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  const loadAll = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const rq = await fetchAccessRequestByParam(id);
      if (!rq) {
        setRequest(null);
        setLoading(false);
        return;
      }
      setRequest(rq);

      const roleCode = String(rq.roleCode || '').toUpperCase();
      const [
        targetDirRes,
        reqDirRes,
        orgsRes,
        scopesRes,
        roleRes,
        allRolesRes,
        matrixRes,
        sodRulesRes,
        sodScanRes,
        auditByNoRes,
        auditByUserRes
      ] = await Promise.all([
        apiFetch(`/api/v1/users-directory?q=${encodeURIComponent(rq.targetUserKey || '')}&page=1&pageSize=50`).catch(() => ({ items: [] })),
        rq.requesterUserKey && rq.requesterUserKey !== rq.targetUserKey
          ? apiFetch(`/api/v1/users-directory?q=${encodeURIComponent(rq.requesterUserKey)}&page=1&pageSize=50`).catch(() => ({ items: [] }))
          : Promise.resolve({ items: [] }),
        apiFetch('/api/orgs').catch(() => ({ items: [], currentOrgId: '' })),
        apiFetch('/api/v1/scopes?page=1&pageSize=50').catch(() => ({ items: [] })),
        roleCode ? apiFetch(`/api/roles/${encodeURIComponent(roleCode)}`).catch(() => null) : Promise.resolve(null),
        apiFetch('/api/roles').catch(() => ({ items: [] })),
        apiFetch('/api/matrix').catch(() => ({ permissions: [], grants: [] })),
        apiFetch('/api/v1/sod-rules?page=1&pageSize=50').catch(() => ({ items: [] })),
        apiFetch('/api/v1/sod-violations/scan').catch(() => ({ items: [] })),
        apiFetch(`/api/v1/audit-logs?q=${encodeURIComponent(rq.requestNo || '')}&page=1&pageSize=50`).catch(() => ({ items: [] })),
        apiFetch(`/api/v1/audit-logs?q=${encodeURIComponent(rq.targetUserKey || '')}&page=1&pageSize=50`).catch(() => ({ items: [] }))
      ]);

      const tMatch = (targetDirRes?.items || []).find(
        (u) => String(u.userKey).toLowerCase() === String(rq.targetUserKey || '').toLowerCase()
      ) || null;
      const rSource = rq.requesterUserKey === rq.targetUserKey ? targetDirRes?.items : reqDirRes?.items;
      const rMatch = (rSource || []).find(
        (u) => String(u.userKey).toLowerCase() === String(rq.requesterUserKey || '').toLowerCase()
      ) || null;

      const orgObj = (orgsRes?.items || []).find((o) => String(o.id) === String(orgsRes?.currentOrgId))
        || (orgsRes?.items || [])[0]
        || null;
      const scopeObj = rq.scopeUnitCode
        ? (scopesRes?.items || []).find((s) => String(s.unitCode).toUpperCase() === String(rq.scopeUnitCode).toUpperCase()) || null
        : null;

      setTargetUser(tMatch);
      setRequesterUser(rMatch);
      setCurrentOrg(orgObj);
      setScopeUnit(scopeObj);
      setRoleDetail(roleRes);
      setAllRoles(allRolesRes?.items || []);
      setMatrix(matrixRes || { permissions: [], grants: [] });
      setSodRules(sodRulesRes?.items || []);

      const allViolations = sodScanRes?.items || sodScanRes?.violations || [];
      setSodViolations(
        allViolations.filter(
          (v) => String(v.userKey || '').toLowerCase() === String(rq.targetUserKey || '').toLowerCase()
        )
      );

      const seenAudit = new Set();
      const mergedAudits = [];
      for (const item of [...(auditByNoRes?.items || []), ...(auditByUserRes?.items || [])]) {
        const key = item.id ?? `${item.createdAt}-${item.action}-${item.target}`;
        if (seenAudit.has(key)) continue;
        const text = `${item.action || ''} ${item.target || ''} ${item.detail || ''}`.toUpperCase();
        const matchesReqNo = rq.requestNo && text.includes(String(rq.requestNo).toUpperCase());
        const matchesJitRole = String(item.action || '').startsWith('JIT.')
          && roleCode
          && text.includes(roleCode)
          && text.includes(String(rq.targetUserKey || '').toUpperCase());
        if (matchesReqNo || matchesJitRole) {
          seenAudit.add(key);
          mergedAudits.push(item);
        }
      }
      mergedAudits.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      setAudits(mergedAudits);
    } catch (err) {
      onNotify?.(err.message || 'Không tải được chi tiết phiếu yêu cầu truy cập.', true);
    } finally {
      setLoading(false);
    }
  }, [id, onNotify]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (request?.status !== 'Provisioned' || !request?.expiresAtUtc) return undefined;
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [request?.status, request?.expiresAtUtc]);

  const roleCodeUpper = String(request?.roleCode || '').toUpperCase();

  const ancestorCodes = useMemo(() => {
    if (!roleCodeUpper) return [];
    const chain = [];
    const visited = new Set([roleCodeUpper]);
    let cur = allRoles.find((r) => String(r.code).toUpperCase() === roleCodeUpper)?.parentRoleCode;
    while (cur) {
      const upper = String(cur).toUpperCase();
      if (visited.has(upper)) break;
      visited.add(upper);
      chain.push(upper);
      cur = allRoles.find((r) => String(r.code).toUpperCase() === upper)?.parentRoleCode;
    }
    return chain;
  }, [allRoles, roleCodeUpper]);

  const directGrantSet = useMemo(() => {
    const s = new Set();
    if (!roleCodeUpper) return s;
    for (const g of matrix.grants || []) {
      if (String(g.roleCode).toUpperCase() === roleCodeUpper) {
        s.add(String(g.permissionCode).toUpperCase());
      }
    }
    return s;
  }, [matrix.grants, roleCodeUpper]);

  const inheritedGrantSet = useMemo(() => {
    const s = new Set();
    if (ancestorCodes.length === 0) return s;
    const ancSet = new Set(ancestorCodes);
    for (const g of matrix.grants || []) {
      if (ancSet.has(String(g.roleCode).toUpperCase())) {
        s.add(String(g.permissionCode).toUpperCase());
      }
    }
    return s;
  }, [matrix.grants, ancestorCodes]);

  const grantedPermissions = useMemo(() => {
    return (matrix.permissions || []).filter((p) => {
      const code = String(p.code).toUpperCase();
      return directGrantSet.has(code) || inheritedGrantSet.has(code);
    });
  }, [matrix.permissions, directGrantSet, inheritedGrantSet]);

  const permModules = useMemo(() => {
    return Array.from(new Set(grantedPermissions.map((p) => p.module || 'General'))).sort();
  }, [grantedPermissions]);

  const filteredPermissions = useMemo(() => {
    const kw = permQuery.trim().toLowerCase();
    return grantedPermissions.filter((p) => {
      if (permModule && (p.module || 'General') !== permModule) return false;
      if (kw && !`${p.code} ${p.name} ${p.module || ''} ${p.dataClassification || ''}`.toLowerCase().includes(kw)) return false;
      return true;
    });
  }, [grantedPermissions, permModule, permQuery]);

  const rolesMap = useMemo(() => {
    const m = {};
    for (const r of allRoles || []) m[String(r.code || '').toUpperCase()] = r;
    return m;
  }, [allRoles]);

  const permsMap = useMemo(() => {
    const m = {};
    for (const p of matrix.permissions || []) m[String(p.code || '').toUpperCase()] = p;
    return m;
  }, [matrix.permissions]);

  const rulesMap = useMemo(() => {
    const m = {};
    for (const r of sodRules || []) m[String(r.ruleCode || '').toUpperCase()] = r;
    return m;
  }, [sodRules]);

  const parsedSodEntries = useMemo(() => {
    if (!request?.sodConflictSummary) return [];
    return String(request.sodConflictSummary)
      .split(';')
      .map((s) => translateSodSummaryEntry(s.trim(), { rulesMap, permsMap, rolesMap }))
      .filter(Boolean);
  }, [request?.sodConflictSummary, rulesMap, permsMap, rolesMap]);

  const relatedSodRules = useMemo(() => {
    if (!roleCodeUpper) return [];
    const effPerms = new Set([...directGrantSet, ...inheritedGrantSet]);
    return sodRules.filter((r) => {
      const l = String(r.leftCode || '').toUpperCase();
      const rt = String(r.rightCode || '').toUpperCase();
      if (r.conflictType === 'ROLE_PAIR') return l === roleCodeUpper || rt === roleCodeUpper;
      return effPerms.has(l) || effPerms.has(rt);
    });
  }, [sodRules, directGrantSet, inheritedGrantSet, roleCodeUpper]);

  const piiPermissionCount = useMemo(() => {
    return grantedPermissions.filter((p) =>
      ['BASIC_PII', 'SENSITIVE_PII', 'FINANCIAL_CRITICAL'].includes(String(p.dataClassification || '').toUpperCase())
    ).length;
  }, [grantedPermissions]);

  useVinaPageExport({
    title: request?.requestNo ? `Phiếu đề nghị ${request.requestNo}` : `Chi tiết yêu cầu truy cập #${id}`,
    onExportExcel: () => exportTableXlsx(
      `Hồ sơ yêu cầu cấp quyền tạm thời — ${request?.requestNo || id}`,
      'ChiTietYeuCauQuyen',
      ['Mã quyền', 'Mô tả quyền', 'Phân hệ', 'Mức độ nhạy cảm', 'Điểm rủi ro', 'Nguồn hiệu lực'],
      grantedPermissions.map((p) => {
        const up = String(p.code).toUpperCase();
        return [
          p.code,
          p.name,
          translateModule(p.module),
          translatePiiClass(p.dataClassification),
          String(p.riskScore ?? 0),
          directGrantSet.has(up) ? 'Trực tiếp' : 'Kế thừa từ vai trò cha'
        ];
      }),
      slugifyFileName(`access-request-${request?.requestNo || id}`),
      `Nhân sự: ${request?.targetUserKey || '—'} · Vai trò: ${roleDetail?.name || request?.roleCode || '—'} · Trạng thái: ${translateJitStatus(request?.status)}`
    ),
    onExportPdf: () => exportTablePdf(
      `HỒ SƠ YÊU CẦU CẤP QUYỀN TẠM THỜI — ${request?.requestNo || id}`,
      `Nhân sự: ${request?.targetUserKey || '—'} · Vai trò: ${roleDetail?.name || request?.roleCode || '—'} (${scopeUnit?.unitName || request?.scopeUnitCode || 'Toàn hệ thống'}) · Trạng thái: ${translateJitStatus(request?.status)}`,
      ['Mã quyền', 'Mô tả', 'Phân hệ', 'Mức độ nhạy cảm', 'Nguồn'],
      grantedPermissions.map((p) => {
        const up = String(p.code).toUpperCase();
        return [
          p.code,
          p.name,
          translateModule(p.module),
          translatePiiClass(p.dataClassification),
          directGrantSet.has(up) ? 'Trực tiếp' : 'Kế thừa'
        ];
      }),
      true,
      slugifyFileName(`access-request-${request?.requestNo || id}`)
    )
  }, [request, roleDetail, scopeUnit, id, grantedPermissions, directGrantSet]);

  const handleAction = async (action) => {
    if (!request) return;
    const trimmed = actionComment.trim();
    if (action === 'REJECT' && trimmed.length < 3) {
      onNotify?.('Vui lòng nhập lý do từ chối (tối thiểu 3 ký tự) trước khi xác nhận.', true);
      return;
    }
    if (action === 'REVOKE' && !window.confirm(`Xác nhận thu hồi ngay quyền tạm thời của phiếu ${request.requestNo}?`)) {
      return;
    }

    const defaultComments = {
      MANAGER_APPROVE: 'Quản lý trực tiếp đã xác nhận nhu cầu công việc và phê duyệt',
      SECURITY_APPROVE: 'Bộ phận An toàn thông tin đã thẩm định rủi ro & phê duyệt',
      PROVISION: 'Cấp quyền tạm thời theo phê duyệt 2 cấp',
      REVOKE: 'Thu hồi quyền tạm thời trước thời hạn',
      REJECT: trimmed
    };

    const actionLabels = {
      MANAGER_APPROVE: 'Quản lý phê duyệt',
      SECURITY_APPROVE: 'Bảo mật phê duyệt',
      PROVISION: 'Cấp quyền tạm thời',
      REVOKE: 'Thu hồi quyền',
      REJECT: 'Từ chối phiếu'
    };

    setSubmitting(true);
    try {
      await apiFetch(`/api/v1/access-requests/${request.id}/action`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          comment: trimmed || defaultComments[action] || ''
        })
      });
      onNotify?.(`Đã thực hiện bước "${actionLabels[action] || action}" cho phiếu ${request.requestNo}`);
      setActionComment('');
      await loadAll();
    } catch (err) {
      onNotify?.(err.message || 'Thực hiện thao tác thất bại.', true);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && !request) {
    return (
      <div className="card" data-no-row-detail="true">
        Đang tải hồ sơ yêu cầu truy cập #{id}...
      </div>
    );
  }

  if (!request) {
    return (
      <div className="card" data-no-row-detail="true">
        <h2 className="card-title">Không tìm thấy phiếu yêu cầu truy cập #{id}</h2>
        <p style={{ color: '#64748b' }}>
          Phiếu yêu cầu không tồn tại hoặc không thuộc tổ chức đang chọn.
        </p>
        <button type="button" className="btn btn-primary" onClick={() => navigate('/access-requests')}>
          ← Quay lại Danh sách Yêu cầu Truy cập
        </button>
      </div>
    );
  }

  const isRejected = request.status === 'Rejected';
  const currentStepIdx = STEP_INDEX[request.status] ?? 0;
  const expiresMs = request.expiresAtUtc ? new Date(request.expiresAtUtc).getTime() : null;
  const provisionedMs = request.provisionedAtUtc ? new Date(request.provisionedAtUtc).getTime() : null;
  const remainingMs = expiresMs !== null ? expiresMs - nowMs : null;
  const totalWindowMs = expiresMs !== null && provisionedMs !== null ? Math.max(1, expiresMs - provisionedMs) : null;
  const remainingPct = totalWindowMs && remainingMs !== null
    ? Math.max(0, Math.min(100, Math.round((remainingMs / totalWindowMs) * 100)))
    : 0;
  const canTakeAction = ['Requested', 'ManagerApproved', 'SecurityApproved', 'Provisioned'].includes(request.status);

  return (
    <div data-no-row-detail="true">
      {/* Header & Breadcrumb */}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-header" style={{ marginBottom: 12 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 12, color: '#64748b', marginBottom: 4 }}>
              <Link to="/access-requests" style={{ color: '#612f8d', textDecoration: 'none', fontWeight: 600 }}>
                Yêu cầu truy cập &amp; cấp quyền tạm thời
              </Link>{' '}
              / <span className="tnum">{request.requestNo}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>
                Hồ sơ yêu cầu <span className="tnum">{request.requestNo}</span>
              </h1>
              <span className={`badge ${STATUS_BADGE[request.status] || 'badge-slate'}`}>
                {translateJitStatus(request.status)}
              </span>
              <span className="badge badge-blue">{roleDetail?.name || rolesMap[roleCodeUpper]?.name || request.roleCode}</span>
              <span className="badge badge-slate">Phạm vi: {scopeUnit?.unitName || request.scopeUnitCode || 'Toàn hệ thống'}</span>
              {request.sodConflictSummary ? (
                <span className={`badge ${request.sodSeverity === 'CRITICAL' ? 'badge-red' : 'badge-amber'}`}>
                  Cảnh báo xung đột ({translateSeverity(request.sodSeverity || 'WARN')})
                </span>
              ) : (
                <span className="badge badge-green">Không có xung đột quyền</span>
              )}
            </div>
            <div style={{ fontSize: 12.5, color: '#475569', marginTop: 4 }}>
              {STATUS_LABEL[request.status] || translateJitStatus(request.status)} · Tạo lúc {fmtDate(request.createdAtUtc)}
              {currentOrg ? ` · Tổ chức: ${currentOrg.name}` : ''}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm" onClick={() => navigate('/access-requests')}>
              ← Danh sách Yêu cầu
            </button>
            <Link
              to={`/masters/users/${encodeURIComponent(request.targetUserKey)}`}
              className="btn btn-sm btn-outline-teal"
              style={{ textDecoration: 'none' }}
            >
              Hồ sơ 360° Nhân sự
            </Link>
            <Link
              to={`/masters/roles/${encodeURIComponent(request.roleCode)}`}
              className="btn btn-sm"
              style={{ textDecoration: 'none' }}
            >
              Mở Vai trò {request.roleCode}
            </Link>
          </div>
        </div>

        {/* Workflow Lifecycle Stepper */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
            gap: 8,
            marginBottom: 14
          }}
        >
          {WORKFLOW_STEPS.map((st, idx) => {
            const completed = !isRejected && (idx < currentStepIdx || (idx === currentStepIdx && st.key === 'AutoRevoked'));
            const active = !isRejected && idx === currentStepIdx && st.key !== 'AutoRevoked';
            const metaText = st.key === 'Requested'
              ? `${request.requesterUserKey || '—'} · ${fmtDate(request.createdAtUtc)}`
              : st.key === 'ManagerApproved'
                ? (request.managerApprovedBy ? `${request.managerApprovedBy} · ${fmtDate(request.managerApprovedAtUtc)}` : 'Chưa duyệt')
                : st.key === 'SecurityApproved'
                  ? (request.securityApprovedBy ? `${request.securityApprovedBy} · ${fmtDate(request.securityApprovedAtUtc)}` : 'Chưa duyệt')
                  : st.key === 'Provisioned'
                    ? (request.provisionedAtUtc ? `Cấp lúc ${fmtDate(request.provisionedAtUtc)}` : 'Chưa cấp phát')
                    : (request.revokedAtUtc ? `Thu hồi lúc ${fmtDate(request.revokedAtUtc)}` : 'Tự thu hồi khi hết hạn');

            return (
              <div
                key={st.key}
                style={{
                  border: `1px solid ${active ? '#612f8d' : completed ? '#86efac' : '#e2e8f0'}`,
                  background: active ? '#ecfdf5' : completed ? '#f0fdf4' : '#f8fafc',
                  borderRadius: 8,
                  padding: '9px 11px',
                  minWidth: 0
                }}
              >
                <div style={{ fontSize: 12.5, fontWeight: 700, color: active || completed ? '#612f8d' : '#475569' }}>
                  {completed ? '✓ ' : active ? '● ' : ''}{st.title}
                </div>
                <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 2 }}>{st.desc}</div>
                <div className="tnum" style={{ fontSize: 11.5, color: '#334155', marginTop: 4, overflowWrap: 'anywhere' }}>
                  {metaText}
                </div>
              </div>
            );
          })}
        </div>

        {isRejected && (
          <div
            style={{
              background: '#fef2f2',
              border: '1px solid #fecaca',
              borderRadius: 8,
              padding: '10px 14px',
              marginBottom: 14,
              color: '#991b1b'
            }}
          >
            <strong>Phiếu đã bị từ chối</strong> bởi <span>{request.rejectedBy || '—'}</span>.
            <div style={{ marginTop: 3, fontSize: 12.5 }}>
              Lý do từ chối: {request.rejectReason || 'Không ghi nhận lý do cụ thể'}
            </div>
          </div>
        )}

        {/* KPI Row */}
        <div className="kpi-grid" style={{ marginBottom: 0 }}>
          <div className="kpi-card">
            <div className="kpi-label">Thời hạn hiệu lực</div>
            <div className="kpi-value" style={{ fontSize: 21 }}>
              {request.durationHours ? `${request.durationHours} giờ` : 'Vĩnh viễn'}
            </div>
            <div className="kpi-sub">
              {request.status === 'Provisioned' && remainingMs !== null
                ? (remainingMs > 0 ? `Còn lại: ${formatDurationMs(remainingMs)}` : 'Đã hết hạn — chờ thu hồi')
                : request.expiresAtUtc
                  ? `Hết hạn: ${fmtDate(request.expiresAtUtc)}`
                  : 'Đồng hồ tính giờ bắt đầu khi cấp quyền'}
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">Phạm vi quyền yêu cầu</div>
            <div className="kpi-value" style={{ fontSize: 21 }}>
              {grantedPermissions.length} quyền
            </div>
            <div className="kpi-sub">
              {directGrantSet.size} trực tiếp · {inheritedGrantSet.size} kế thừa · {piiPermissionCount} dữ liệu nhạy cảm
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">Kiểm tra xung đột quyền</div>
            <div
              className="kpi-value"
              style={{ fontSize: 21, color: request.sodConflictSummary || sodViolations.length > 0 ? '#dc2626' : '#612f8d' }}
            >
              {parsedSodEntries.length > 0 ? `${parsedSodEntries.length} xung đột` : '0 xung đột'}
            </div>
            <div className="kpi-sub">
              {request.sodSeverity ? `Mức cao nhất: ${translateSeverity(request.sodSeverity)}` : 'Không phát hiện xung đột phân tách nhiệm vụ'}
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">Hạn mức phê duyệt</div>
            <div className="kpi-value" style={{ fontSize: 18 }}>
              {fmtMoney(roleDetail?.maxApprovalAmountVnd)}
            </div>
            <div className="kpi-sub">
              Mức rủi ro vai trò: {translateSeverity(roleDetail?.riskLevel || 'MEDIUM')} · Tối đa {roleDetail?.maxJitHours ?? 72} giờ
            </div>
          </div>
        </div>
      </div>

      {/* Identity, Org & Time-Bound Expiry / Workflow Action */}
      <div className="grid-2" style={{ marginBottom: 16 }}>
        {/* Left: Requester & Target Identity / Org */}
        <div className="card" style={{ marginBottom: 0 }}>
          <div className="card-header">
            <h2 className="card-title">Thông tin Người được cấp quyền, Người đề nghị &amp; Phạm vi</h2>
          </div>

          <div style={{ display: 'grid', gap: 12 }}>
            <div style={{ padding: 12, borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: 6 }}>
                Người được cấp quyền
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>
                    {targetUser?.fullName || request.targetUserKey}
                  </div>
                  <div style={{ color: '#612f8d', fontSize: 12.5 }}>
                    <Link to={`/masters/users/${encodeURIComponent(request.targetUserKey)}`} style={{ color: '#612f8d', textDecoration: 'none' }}>
                      {request.targetUserKey}
                    </Link>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                  <span className={`badge ${riskBadgeClass(targetUser?.status || 'ACTIVE')}`}>
                    {translateUserStatus(targetUser?.status || 'ACTIVE')}
                  </span>
                  <span className={`badge ${targetUser?.mfaEnabled === false ? 'badge-red' : 'badge-green'}`}>
                    Xác thực 2 lớp: {targetUser?.mfaEnabled === false ? 'Tắt' : 'Bật'}
                  </span>
                </div>
              </div>
              <div className="info-kv-grid" style={{ marginTop: 10 }}>
                <div><strong>Mã nhân viên:</strong> <span className="tnum">{targetUser?.employeeCode || '—'}</span></div>
                <div><strong>Chức danh:</strong> {targetUser?.jobTitle || '—'}</div>
                <div><strong>Đơn vị trực thuộc:</strong> {targetUser?.departmentUnitCode || '—'}</div>
                <div><strong>Quản lý trực tiếp:</strong> {targetUser?.managerUserKey || '—'}</div>
                <div><strong>Loại nhân sự:</strong> {translateEmploymentType(targetUser?.employmentType || 'FULLTIME')}</div>
                <div><strong>Bậc bảo mật:</strong> Mức {targetUser?.clearanceLevel ?? 2}</div>
              </div>
            </div>

            <div style={{ padding: 12, borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: 6 }}>
                Người đề nghị &amp; Phạm vi áp dụng
              </div>
              <div className="info-kv-grid">
                <div>
                  <strong>Người đề nghị:</strong>{' '}
                  {requesterUser?.fullName ? `${requesterUser.fullName} (${request.requesterUserKey})` : (request.requesterUserKey || '—')}
                </div>
                <div>
                  <strong>Tổ chức:</strong>{' '}
                  {currentOrg ? `${currentOrg.name}` : 'Tổ chức hiện tại'}
                </div>
                <div>
                  <strong>Phạm vi áp dụng:</strong>{' '}
                  <span style={{ fontWeight: 600 }}>{scopeUnit?.unitName || request.scopeUnitCode || 'Toàn hệ thống'}</span>
                </div>
                <div>
                  <strong>Loại đơn vị:</strong>{' '}
                  {scopeUnit ? translateUnitType(scopeUnit.unitType) : (request.scopeUnitCode ? `Mã đơn vị ${request.scopeUnitCode}` : 'Không giới hạn chi nhánh/kho')}
                </div>
              </div>
              <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid #e2e8f0', fontSize: 12.5 }}>
                <div style={{ fontWeight: 700, color: '#334155', marginBottom: 4 }}>Lý do đề nghị:</div>
                <div style={{ color: '#0f172a', whiteSpace: 'pre-wrap' }}>{request.businessReason || '—'}</div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Time-Bound Expiry & Approval/Rejection Workflow */}
        <div className="card" style={{ marginBottom: 0 }}>
          <div className="card-header">
            <h2 className="card-title">Thời hạn hiệu lực tạm thời &amp; Phê duyệt</h2>
          </div>

          {/* Time-bound Expiry Box */}
          <div
            style={{
              padding: 12,
              borderRadius: 8,
              background: request.status === 'Provisioned'
                ? (remainingMs !== null && remainingMs <= 0 ? '#fef2f2' : '#ecfdf5')
                : '#f8fafc',
              border: `1px solid ${request.status === 'Provisioned'
                ? (remainingMs !== null && remainingMs <= 0 ? '#fecaca' : '#86efac')
                : '#e2e8f0'}`,
              marginBottom: 14
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
                  Thời hạn hiệu lực tạm thời
                </div>
                <div className="tnum" style={{ fontSize: 18, fontWeight: 800, marginTop: 2, color: request.status === 'Provisioned' && remainingMs !== null && remainingMs <= 0 ? '#dc2626' : '#0f172a' }}>
                  {request.status === 'Provisioned' && remainingMs !== null
                    ? (remainingMs > 0 ? `Còn ${formatDurationMs(remainingMs)}` : 'ĐÃ HẾT THỜI HẠN HIỆU LỰC')
                    : request.status === 'AutoRevoked'
                      ? 'Đã tự động thu hồi'
                      : request.status === 'Rejected'
                        ? 'Không kích hoạt (Đã từ chối)'
                        : `Dự kiến ${request.durationHours || 24} giờ kể từ khi cấp quyền`}
                </div>
              </div>
              <span className={`badge ${STATUS_BADGE[request.status] || 'badge-slate'}`}>
                {translateJitStatus(request.status)}
              </span>
            </div>

            {request.status === 'Provisioned' && totalWindowMs && (
              <div style={{ height: 6, background: '#e2e8f0', borderRadius: 99, overflow: 'hidden', marginTop: 8 }}>
                <div
                  style={{
                    width: `${remainingPct}%`,
                    height: '100%',
                    background: remainingPct <= 15 ? '#dc2626' : '#612f8d',
                    transition: 'width 0.5s linear'
                  }}
                />
              </div>
            )}

            <div className="info-kv-grid tnum" style={{ marginTop: 10 }}>
              <div><strong>Tạo phiếu:</strong> {fmtDate(request.createdAtUtc)}</div>
              <div><strong>Cấp quyền lúc:</strong> {fmtDate(request.provisionedAtUtc)}</div>
              <div><strong>Hết hạn tự động:</strong> {fmtDate(request.expiresAtUtc)}</div>
              <div><strong>Thu hồi thực tế:</strong> {fmtDate(request.revokedAtUtc)}</div>
            </div>
          </div>

          {/* Workflow Action Panel */}
          {canTakeAction ? (
            <div style={{ display: 'grid', gap: 10 }}>
              <div className="form-field">
                <label>Ghi chú thẩm định / Lý do phê duyệt hoặc từ chối</label>
                <textarea
                  className="textarea"
                  rows={3}
                  value={actionComment}
                  onChange={(e) => setActionComment(e.target.value)}
                  placeholder="Nhập căn cứ phê duyệt, điều kiện giảm thiểu rủi ro xung đột hoặc lý do từ chối (bắt buộc khi Từ chối)..."
                />
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {request.status === 'Requested' && (
                  <>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={submitting}
                      onClick={() => handleAction('MANAGER_APPROVE')}
                    >
                      Quản lý phê duyệt (Bước 1)
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger"
                      disabled={submitting}
                      onClick={() => handleAction('REJECT')}
                    >
                      Từ chối phiếu
                    </button>
                  </>
                )}
                {request.status === 'ManagerApproved' && (
                  <>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={submitting}
                      onClick={() => handleAction('SECURITY_APPROVE')}
                    >
                      Bảo mật phê duyệt (Bước 2)
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger"
                      disabled={submitting}
                      onClick={() => handleAction('REJECT')}
                    >
                      Từ chối phiếu
                    </button>
                  </>
                )}
                {request.status === 'SecurityApproved' && (
                  <>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={submitting}
                      onClick={() => handleAction('PROVISION')}
                    >
                      Cấp quyền tạm thời ngay
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger"
                      disabled={submitting}
                      onClick={() => handleAction('REJECT')}
                    >
                      Từ chối trước cấp quyền
                    </button>
                  </>
                )}
                {request.status === 'Provisioned' && (
                  <button
                    type="button"
                    className="btn btn-danger"
                    disabled={submitting}
                    onClick={() => handleAction('REVOKE')}
                  >
                    Thu hồi quyền ngay lập tức
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div style={{ padding: 12, borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: 12.5, color: '#475569' }}>
              Phiếu đã ở trạng thái kết thúc (<strong>{translateJitStatus(request.status)}</strong>). Toàn bộ lịch sử thao tác đã được lưu trong nhật ký theo dõi bên dưới.
            </div>
          )}
        </div>
      </div>

      {/* SoD Conflict Check Results */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Kết quả kiểm tra xung đột quyền hạn</h2>
            <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
              Đối chiếu tự động quyền hiện tại của <strong>{targetUser?.fullName || request.targetUserKey}</strong> với vai trò yêu cầu <strong>{roleDetail?.name || rolesMap[roleCodeUpper]?.name || request.roleCode}</strong>
            </div>
          </div>
          <span className={`badge ${parsedSodEntries.length > 0 ? (request.sodSeverity === 'CRITICAL' ? 'badge-red' : 'badge-amber') : 'badge-green'}`}>
            {parsedSodEntries.length > 0 ? `Phát hiện ${parsedSodEntries.length} xung đột` : 'Không có xung đột quyền'}
          </span>
        </div>

        {parsedSodEntries.length > 0 ? (
          <div style={{ display: 'grid', gap: 8, marginBottom: 14 }}>
            {parsedSodEntries.map((entry, idx) => (
              <div
                key={idx}
                style={{
                  padding: '9px 12px',
                  borderRadius: 8,
                  background: request.sodSeverity === 'CRITICAL' ? '#fef2f2' : '#fffbeb',
                  border: `1px solid ${request.sodSeverity === 'CRITICAL' ? '#fecaca' : '#fde68a'}`,
                  fontSize: 12.5,
                  color: '#0f172a'
                }}
              >
                <span style={{ fontWeight: 700 }}>{entry}</span>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ padding: '10px 12px', borderRadius: 8, background: '#ecfdf5', border: '1px solid #86efac', color: '#065f46', fontSize: 12.5, marginBottom: 14 }}>
            Tại thời điểm lập phiếu, vai trò <strong>{roleDetail?.name || rolesMap[roleCodeUpper]?.name || request.roleCode}</strong> không gây xung đột với các quyền hiện có của <strong>{targetUser?.fullName || request.targetUserKey}</strong>.
          </div>
        )}

        <div className="stack-1">
          <div>
            <h3 className="card-title" style={{ marginBottom: 8, fontSize: 13.5 }}>
              Xung đột phân tách nhiệm vụ hiện hữu ({sodViolations.length})
            </h3>
            <div className="table-wrap" data-no-row-detail="true">
              <table>
                <thead>
                  <tr>
                    <th style={{ width: '28%' }}>Quy tắc kiểm soát</th>
                    <th style={{ width: '40%' }}>Cặp quyền / vai trò xung đột</th>
                    <th style={{ width: '14%' }}>Mức độ</th>
                    <th style={{ width: '18%' }}>Biện pháp kiểm soát</th>
                  </tr>
                </thead>
                <tbody>
                  {sodViolations.map((v, idx) => {
                    const leftLabel = v.leftName || permsMap[String(v.leftCode || '').toUpperCase()]?.name || rolesMap[String(v.leftCode || '').toUpperCase()]?.name || v.leftCode;
                    const rightLabel = v.rightName || permsMap[String(v.rightCode || '').toUpperCase()]?.name || rolesMap[String(v.rightCode || '').toUpperCase()]?.name || v.rightCode;
                    return (
                      <tr key={idx}>
                        <td>
                          <div style={{ fontWeight: 700 }}>{v.ruleName || v.ruleCode}</div>
                          {v.mitigationNote ? <div className="cell-sub">{v.mitigationNote}</div> : null}
                        </td>
                        <td>{leftLabel} <strong>xung đột với</strong> {rightLabel}</td>
                        <td><span className={`badge ${riskBadgeClass(v.severity)}`}>{v.severityVi || translateSeverity(v.severity)}</span></td>
                        <td><span className="badge badge-amber">{v.enforcementVi || translateEnforcement(v.enforcementMode || 'WARN')}</span></td>
                      </tr>
                    );
                  })}
                  {sodViolations.length === 0 && (
                    <tr>
                      <td colSpan={4} style={{ textAlign: 'center', color: '#612f8d', padding: 14 }}>
                        Không ghi nhận xung đột phân tách nhiệm vụ hiện hữu trên tài khoản này.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h3 className="card-title" style={{ marginBottom: 8, fontSize: 13.5 }}>
              Quy tắc kiểm soát liên quan tới vai trò {roleDetail?.name || rolesMap[roleCodeUpper]?.name || request.roleCode} ({relatedSodRules.length})
            </h3>
            <div className="table-wrap" data-no-row-detail="true">
              <table>
                <thead>
                  <tr>
                    <th style={{ width: '28%' }}>Tên quy tắc</th>
                    <th style={{ width: '40%' }}>Cặp xung đột</th>
                    <th style={{ width: '14%' }}>Mức độ</th>
                    <th style={{ width: '18%' }}>Chuẩn áp dụng</th>
                  </tr>
                </thead>
                <tbody>
                  {relatedSodRules.map((r) => {
                    const leftLabel = r.conflictType === 'ROLE_PAIR'
                      ? (rolesMap[String(r.leftCode || '').toUpperCase()]?.name || r.leftCode)
                      : (permsMap[String(r.leftCode || '').toUpperCase()]?.name || r.leftCode);
                    const rightLabel = r.conflictType === 'ROLE_PAIR'
                      ? (rolesMap[String(r.rightCode || '').toUpperCase()]?.name || r.rightCode)
                      : (permsMap[String(r.rightCode || '').toUpperCase()]?.name || r.rightCode);
                    return (
                      <tr key={r.ruleCode}>
                        <td style={{ fontWeight: 700 }}>{r.ruleName || r.ruleCode}</td>
                        <td>{leftLabel} <strong>xung đột với</strong> {rightLabel}</td>
                        <td><span className={`badge ${riskBadgeClass(r.severity)}`}>{translateSeverity(r.severity)}</span></td>
                        <td>{r.complianceRef || '—'}</td>
                      </tr>
                    );
                  })}
                  {relatedSodRules.length === 0 && (
                    <tr>
                      <td colSpan={4} style={{ textAlign: 'center', color: '#64748b', padding: 14 }}>
                        Chưa có quy tắc xung đột nào gắn trực tiếp với vai trò này.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* Requested Role & Exact Permission Scope */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              Vai trò yêu cầu &amp; Danh sách quyền chi tiết ({grantedPermissions.length} quyền hiệu lực)
            </h2>
            <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
              Vai trò: <strong>{roleDetail?.name || request.roleCode}</strong> ({translateRoleType(roleDetail?.roleType || 'BUSINESS')})
              {ancestorCodes.length > 0 ? ` · Kế thừa từ: ${ancestorCodes.map((c) => rolesMap[c]?.name || c).join(' → ')}` : ' · Vai trò cấp gốc'}
            </div>
          </div>
          <Link
            to={`/masters/roles/${encodeURIComponent(request.roleCode)}`}
            className="btn btn-sm btn-outline-teal"
            style={{ textDecoration: 'none' }}
          >
            Xem Ma trận Vai trò →
          </Link>
        </div>

        <div className="toolbar">
          <div className="toolbar-left">
            <input
              className="input"
              style={{ minWidth: 230 }}
              placeholder="Tìm tên quyền, mã quyền, phân loại..."
              value={permQuery}
              onChange={(e) => setPermQuery(e.target.value)}
            />
            <select className="select" value={permModule} onChange={(e) => setPermModule(e.target.value)}>
              <option value="">Tất cả phân hệ ({permModules.length})</option>
              {permModules.map((m) => <option key={m} value={m}>{translateModule(m)}</option>)}
            </select>
          </div>
          <span style={{ fontSize: 12, color: '#64748b' }}>
            Hiển thị {filteredPermissions.length} / {grantedPermissions.length} quyền
          </span>
        </div>

        <div className="table-wrap" data-no-row-detail="true">
          <table>
            <thead>
              <tr>
                <th style={{ width: '36%' }}>Quyền chức năng</th>
                <th style={{ width: '24%' }}>Phân hệ &amp; Thao tác</th>
                <th style={{ width: '24%' }}>Mức độ nhạy cảm dữ liệu</th>
                <th style={{ width: '16%' }}>Nguồn hiệu lực</th>
              </tr>
            </thead>
            <tbody>
              {filteredPermissions.map((p) => {
                const up = String(p.code).toUpperCase();
                const isDirect = directGrantSet.has(up);
                const isInherited = inheritedGrantSet.has(up);
                return (
                  <tr key={p.code}>
                    <td>
                      <div style={{ fontWeight: 700, color: '#0f172a' }}>{p.name}</div>
                      <div className="cell-sub tnum">{p.code}</div>
                    </td>
                    <td>
                      <span className="badge badge-blue">{translateModule(p.module)}</span>
                      <div className="cell-sub">Thao tác: {translateActionVerb(p.actionVerb, p.code)}</div>
                    </td>
                    <td>
                      <span className={`badge ${riskBadgeClass(p.dataClassification)}`}>
                        {translatePiiClass(p.dataClassification)}
                      </span>
                      <div className="cell-sub tnum">Điểm rủi ro: {p.riskScore ?? 0}</div>
                    </td>
                    <td>
                      {isDirect ? <span className="badge badge-green">Trực tiếp</span> : null}{' '}
                      {isInherited ? <span className="badge badge-amber">Kế thừa cha</span> : null}
                    </td>
                  </tr>
                );
              })}
              {filteredPermissions.length === 0 && (
                <tr>
                  <td colSpan={4} style={{ textAlign: 'center', color: '#64748b', padding: 16 }}>
                    Không có quyền nào khớp bộ lọc hiện tại.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Audit History */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Nhật ký theo dõi thay đổi &amp; phê duyệt ({audits.length} bản ghi)</h2>
            <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
              Ghi lại toàn bộ quá trình lập phiếu, phê duyệt các cấp, cấp quyền và tự động thu hồi (có mã xác thực chống sửa đổi)
            </div>
          </div>
          <Link to="/audit-logs" className="btn btn-sm" style={{ textDecoration: 'none' }}>
            Xem toàn bộ nhật ký →
          </Link>
        </div>

        <div className="table-wrap" data-no-row-detail="true">
          <table>
            <thead>
              <tr>
                <th style={{ width: '15%' }}>Thời điểm</th>
                <th style={{ width: '21%' }}>Thao tác</th>
                <th style={{ width: '17%' }}>Người thực hiện</th>
                <th style={{ width: '24%' }}>Nội dung chi tiết</th>
                <th style={{ width: '13%' }}>Kết quả</th>
                <th className="hide-mobile" style={{ width: '10%' }}>Mã xác thực</th>
              </tr>
            </thead>
            <tbody>
              {audits.map((a, idx) => (
                <tr key={a.id ?? idx}>
                  <td className="tnum" style={{ fontSize: 12 }}>{fmtDate(a.createdAt || a.createdAtUtc)}</td>
                  <td>
                    <span className="badge badge-blue">{translateAuditAction(a.action)}</span>
                  </td>
                  <td>{a.actor || 'Hệ thống'}</td>
                  <td>
                    <div>{a.detail || '—'}</div>
                    {a.target ? <div className="cell-sub">Đối tượng: {a.target}</div> : null}
                  </td>
                  <td>
                    <span className={`badge ${a.allowed === false ? 'badge-red' : 'badge-green'}`}>
                      {translateAuditResult(a.allowed)}
                    </span>
                  </td>
                  <td className="hide-mobile code-hash">
                    {a.entryHash ? `${String(a.entryHash).slice(0, 12)}…` : '—'}
                  </td>
                </tr>
              ))}
              {audits.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', color: '#64748b', padding: 18 }}>
                    Chưa ghi nhận thay đổi nào cho phiếu {request.requestNo}.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
