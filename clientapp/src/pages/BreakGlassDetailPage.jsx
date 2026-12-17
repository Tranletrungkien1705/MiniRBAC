import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { apiFetch, exportTablePdf, exportTableXlsx, slugifyFileName } from '../api';
import { useVinaPageExport } from '../vinacore-ui';
import {
  translateBreakGlassStatus,
  translatePiiClass,
  translatePostReview,
  translateSeverity,
  userOptionLabel
} from '../utils/rbacLabels';

const STATUS_BADGE = {
  REQUESTED: 'badge-blue',
  PENDING_L2: 'badge-amber',
  ACTIVE_EMERGENCY: 'badge-red',
  POST_REVIEW_PENDING: 'badge-amber',
  AUDITED_CLOSED: 'badge-green',
  VIOLATION_FLAGGED: 'badge-red',
  REJECTED: 'badge-slate'
};

const STATUS_DESC = {
  REQUESTED: 'Chờ Phê duyệt Cấp 1 (Dual-Approval Bước 1)',
  PENDING_L2: 'Đã duyệt L1 · Chờ Đồng phê duyệt Cấp 2 & Kích hoạt',
  ACTIVE_EMERGENCY: 'Đang nâng quyền khẩn cấp — Đồng hồ tự thu hồi đang chạy',
  POST_REVIEW_PENDING: 'Đã thu hồi đặc quyền · Bắt buộc hậu kiểm trong 24 giờ',
  AUDITED_CLOSED: 'Đã hoàn tất hậu kiểm (PASSED) & Đóng hồ sơ',
  VIOLATION_FLAGGED: 'Hậu kiểm phát hiện vi phạm phạm vi (VIOLATION)',
  REJECTED: 'Đã hủy / Từ chối trước khi kích hoạt'
};

const BG_STEPS = [
  { key: 'REQUESTED', title: '1. Mở sự cố & Yêu cầu', desc: 'Gắn Ticket ITSM' },
  { key: 'PENDING_L2', title: '2. Duyệt L1 (Cấp 1)', desc: 'Xác thực sự cố P1' },
  { key: 'ACTIVE_EMERGENCY', title: '3. Duyệt L2 & Kích hoạt', desc: 'Dual-Approval độc lập' },
  { key: 'POST_REVIEW_PENDING', title: '4. Thu hồi & Chờ hậu kiểm', desc: 'Tự đóng khi hết TTL' },
  { key: 'CLOSED', title: '5. Hậu kiểm & Niêm phong', desc: 'ISO 27001 A.8.2' }
];

const BG_STEP_INDEX = {
  REQUESTED: 0,
  PENDING_L2: 1,
  ACTIVE_EMERGENCY: 2,
  POST_REVIEW_PENDING: 3,
  AUDITED_CLOSED: 4,
  VIOLATION_FLAGGED: 4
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
  if (['CRITICAL', 'SENSITIVE_PII', 'FINANCIAL_CRITICAL', 'VIOLATION', 'VIOLATION_FLAGGED', 'ACTIVE_EMERGENCY', 'DENY', 'REVOKED'].includes(s)) {
    return 'badge-red';
  }
  if (['HIGH', 'BASIC_PII', 'PENDING_L2', 'POST_REVIEW_PENDING'].includes(s)) {
    return 'badge-amber';
  }
  if (['ACTIVE', 'LOW', 'PASSED', 'AUDITED_CLOSED', 'ALLOW', 'PUBLIC'].includes(s)) {
    return 'badge-green';
  }
  return 'badge-blue';
}

function formatCountdownMs(ms) {
  if (ms <= 0) return '00:00:00';
  const totalSec = Math.floor(ms / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

async function fetchBreakGlassByParam(rawId) {
  const needle = String(rawId || '').trim();
  if (!needle) return null;
  const isNumeric = /^\d+$/.test(needle);
  const firstQs = new URLSearchParams({ page: '1', pageSize: '50' });
  if (!isNumeric) firstQs.set('q', needle);

  const first = await apiFetch(`/api/v1/break-glass?${firstQs}`);
  const match = (list) => (list || []).find(
    (item) => String(item.id) === needle || String(item.sessionNo || '').toUpperCase() === needle.toUpperCase()
  );

  let found = match(first?.items);
  if (found) return found;

  const totalPages = Math.min(Number(first?.totalPages) || 1, 20);
  for (let p = 2; p <= totalPages; p += 1) {
    const qs = new URLSearchParams({ page: String(p), pageSize: '50' });
    if (!isNumeric) qs.set('q', needle);
    const res = await apiFetch(`/api/v1/break-glass?${qs}`);
    found = match(res?.items);
    if (found) return found;
  }
  return null;
}

export function BreakGlassDetailPage({ onNotify }) {
  const { id } = useParams();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [session, setSession] = useState(null);
  const [targetUser, setTargetUser] = useState(null);
  const [directoryUsers, setDirectoryUsers] = useState([]);
  const [scopeUnit, setScopeUnit] = useState(null);
  const [roleDetail, setRoleDetail] = useState(null);
  const [allRoles, setAllRoles] = useState([]);
  const [matrix, setMatrix] = useState({ permissions: [], grants: [] });
  const [audits, setAudits] = useState([]);
  const [chainStatus, setChainStatus] = useState(null);

  // Inline workflow states
  const [l1Comment, setL1Comment] = useState('');
  const [coApprover, setCoApprover] = useState('hanh.vu@vinacore.vn');
  const [l2Comment, setL2Comment] = useState('');
  const [revokeReason, setRevokeReason] = useState('');
  const [postReviewStatus, setPostReviewStatus] = useState('PASSED');
  const [postReviewNotes, setPostReviewNotes] = useState('');

  // Filters & live TTL clock
  const [permQuery, setPermQuery] = useState('');
  const [permModule, setPermModule] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  const loadAll = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const bg = await fetchBreakGlassByParam(id);
      if (!bg) {
        setSession(null);
        setLoading(false);
        return;
      }
      setSession(bg);
      setCoApprover((prev) => {
        if (prev && prev !== bg.firstApprover && prev !== bg.userKey) return prev;
        return bg.firstApprover === 'hanh.vu@vinacore.vn' ? 'minh.ngo@vinacore.vn' : 'hanh.vu@vinacore.vn';
      });

      const roleCode = String(bg.roleCode || '').toUpperCase();
      const [
        usersRes,
        scopesRes,
        roleRes,
        allRolesRes,
        matrixRes,
        auditBySessionRes,
        auditByUserRes
      ] = await Promise.all([
        apiFetch('/api/v1/users-directory?page=1&pageSize=50').catch(() => ({ items: [] })),
        apiFetch('/api/v1/scopes?page=1&pageSize=50').catch(() => ({ items: [] })),
        roleCode ? apiFetch(`/api/roles/${encodeURIComponent(roleCode)}`).catch(() => null) : Promise.resolve(null),
        apiFetch('/api/roles').catch(() => ({ items: [] })),
        apiFetch('/api/matrix').catch(() => ({ permissions: [], grants: [] })),
        apiFetch(`/api/v1/audit-logs?q=${encodeURIComponent(bg.sessionNo || '')}&page=1&pageSize=50`).catch(() => ({ items: [] })),
        apiFetch(`/api/v1/audit-logs?q=${encodeURIComponent(bg.userKey || '')}&page=1&pageSize=50`).catch(() => ({ items: [] }))
      ]);

      const userItems = usersRes?.items || [];
      setDirectoryUsers(userItems);
      const tUser = userItems.find((u) => String(u.userKey).toLowerCase() === String(bg.userKey || '').toLowerCase()) || null;
      setTargetUser(tUser);

      const sUnit = bg.scopeUnitCode
        ? (scopesRes?.items || []).find((s) => String(s.unitCode).toUpperCase() === String(bg.scopeUnitCode).toUpperCase()) || null
        : null;
      setScopeUnit(sUnit);

      setRoleDetail(roleRes);
      setAllRoles(allRolesRes?.items || []);
      setMatrix(matrixRes || { permissions: [], grants: [] });

      // Merge session lifecycle audit logs + user activity during emergency window
      const winStart = bg.activatedAtUtc ? new Date(bg.activatedAtUtc).getTime() - 5 * 60 * 1000 : null;
      const winEnd = (bg.closedAtUtc || bg.expiresAtUtc)
        ? new Date(bg.closedAtUtc || bg.expiresAtUtc).getTime() + 15 * 60 * 1000
        : null;

      const seen = new Set();
      const merged = [];
      for (const item of [...(auditBySessionRes?.items || []), ...(auditByUserRes?.items || [])]) {
        const key = item.id ?? `${item.createdAt}-${item.action}-${item.target}`;
        if (seen.has(key)) continue;
        const text = `${item.action || ''} ${item.target || ''} ${item.detail || ''}`.toUpperCase();
        const isSessionLog = bg.sessionNo && text.includes(String(bg.sessionNo).toUpperCase());
        const isTicketLog = bg.incidentTicketNo && text.includes(String(bg.incidentTicketNo).toUpperCase());
        const ts = item.createdAt ? new Date(item.createdAt).getTime() : 0;
        const inEmergencyWindow = winStart !== null && winEnd !== null && ts >= winStart && ts <= winEnd;
        if (isSessionLog || isTicketLog || inEmergencyWindow) {
          seen.add(key);
          merged.push({
            ...item,
            _inWindow: inEmergencyWindow && !isSessionLog
          });
        }
      }
      merged.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      setAudits(merged);
    } catch (err) {
      onNotify?.(err.message || 'Không tải được hồ sơ Break-Glass.', true);
    } finally {
      setLoading(false);
    }
  }, [id, onNotify]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (session?.status !== 'ACTIVE_EMERGENCY' || !session?.expiresAtUtc) return undefined;
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [session?.status, session?.expiresAtUtc]);

  const roleCodeUpper = String(session?.roleCode || '').toUpperCase();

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

  const elevatedPermissions = useMemo(() => {
    return (matrix.permissions || []).filter((p) => {
      const up = String(p.code).toUpperCase();
      return directGrantSet.has(up) || inheritedGrantSet.has(up);
    });
  }, [matrix.permissions, directGrantSet, inheritedGrantSet]);

  const permModules = useMemo(() => {
    return Array.from(new Set(elevatedPermissions.map((p) => p.module || 'General'))).sort();
  }, [elevatedPermissions]);

  const filteredPermissions = useMemo(() => {
    const kw = permQuery.trim().toLowerCase();
    return elevatedPermissions.filter((p) => {
      if (permModule && (p.module || 'General') !== permModule) return false;
      if (kw && !`${p.code} ${p.name} ${p.module || ''} ${p.dataClassification || ''}`.toLowerCase().includes(kw)) return false;
      return true;
    });
  }, [elevatedPermissions, permModule, permQuery]);

  const criticalPrivCount = useMemo(() => {
    return elevatedPermissions.filter((p) =>
      (p.riskScore ?? 0) >= 70 || ['SENSITIVE_PII', 'FINANCIAL_CRITICAL'].includes(String(p.dataClassification || '').toUpperCase())
    ).length;
  }, [elevatedPermissions]);

  useVinaPageExport({
    title: session?.sessionNo ? `Hồ sơ Break-Glass ${session.sessionNo}` : `Chi tiết Break-Glass #${id}`,
    onExportExcel: () => exportTableXlsx(
      `Hồ sơ Nâng quyền Khẩn cấp Break-Glass — ${session?.sessionNo || id}`,
      'BreakGlassDetail',
      ['Thời điểm', 'Hành động', 'Tác nhân', 'Đối tượng', 'Chi tiết', 'Kết quả', 'SHA-256 Hash'],
      audits.map((a) => [
        fmtDate(a.createdAt || a.createdAtUtc),
        a.action,
        a.actor || 'system',
        a.target || '—',
        a.detail || '—',
        a.allowed === false ? 'DENY / REVOKED' : 'ALLOW',
        a.entryHash || '—'
      ]),
      slugifyFileName(`break-glass-${session?.sessionNo || id}`),
      `Ticket: ${session?.incidentTicketNo || '—'} · Nhân sự: ${session?.userKey || '—'} · Vai trò: ${session?.roleCode || '—'} · Trạng thái: ${session?.status || '—'}`
    ),
    onExportPdf: () => exportTablePdf(
      `HỒ SƠ NÂNG QUYỀN KHẨN CẤP BREAK-GLASS — ${session?.sessionNo || id}`,
      `Ticket ${session?.incidentTicketNo || '—'} · ${session?.userKey || '—'} (${session?.roleCode || '—'}) · L1: ${session?.firstApprover || '—'} · L2: ${session?.secondApprover || '—'}`,
      ['Thời điểm', 'Hành động', 'Tác nhân', 'Chi tiết', 'Kết quả'],
      audits.map((a) => [
        fmtDate(a.createdAt || a.createdAtUtc),
        a.action,
        a.actor || 'system',
        a.detail || '—',
        a.allowed === false ? 'DENY / REVOKED' : 'ALLOW'
      ]),
      true,
      slugifyFileName(`break-glass-${session?.sessionNo || id}`)
    )
  }, [session, id, audits]);

  const handleApproveL1 = async (e) => {
    e.preventDefault();
    if (!session) return;
    setSubmitting(true);
    try {
      await apiFetch(`/api/v1/break-glass/${session.id}/approve-l1`, {
        method: 'POST',
        body: JSON.stringify({
          comment: l1Comment.trim() || 'Phê duyệt Cấp 1 — xác nhận đúng sự cố khẩn cấp'
        })
      });
      onNotify?.(`Đã phê duyệt Cấp 1 cho phiên ${session.sessionNo}`);
      setL1Comment('');
      await loadAll();
    } catch (err) {
      onNotify?.(err.message, true);
    } finally {
      setSubmitting(false);
    }
  };

  const handleApproveL2 = async (e) => {
    e.preventDefault();
    if (!session) return;
    setSubmitting(true);
    try {
      await apiFetch(`/api/v1/break-glass/${session.id}/approve-l2`, {
        method: 'POST',
        body: JSON.stringify({
          comment: l2Comment.trim() || 'Đồng phê duyệt Cấp 2 & kích hoạt phiên khẩn cấp',
          coApproverUserKey: coApprover.trim() || null
        })
      });
      onNotify?.(`Đã kích hoạt phiên khẩn cấp ${session.sessionNo} (${session.durationMinutes} phút)`);
      setL2Comment('');
      await loadAll();
    } catch (err) {
      onNotify?.(err.message, true);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevoke = async () => {
    if (!session) return;
    const isActive = session.status === 'ACTIVE_EMERGENCY';
    const confirmMsg = isActive
      ? `Thu hồi khẩn cấp phiên ${session.sessionNo} ngay lập tức và chuyển sang hàng đợi hậu kiểm bắt buộc?`
      : `Hủy / từ chối yêu cầu Break-Glass ${session.sessionNo}?`;
    if (!window.confirm(confirmMsg)) return;

    setSubmitting(true);
    try {
      await apiFetch(`/api/v1/break-glass/${session.id}/revoke`, {
        method: 'POST',
        body: JSON.stringify({
          action: 'REVOKE',
          comment: revokeReason.trim() || (isActive ? 'Thu hồi sớm sau khi xử lý xong sự cố' : 'Hủy yêu cầu nâng quyền khẩn cấp')
        })
      });
      onNotify?.(isActive ? `Đã thu hồi phiên ${session.sessionNo} — chuyển sang hậu kiểm` : `Đã hủy phiên ${session.sessionNo}`);
      setRevokeReason('');
      await loadAll();
    } catch (err) {
      onNotify?.(err.message, true);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePostReview = async (e) => {
    e.preventDefault();
    if (!session) return;
    if (postReviewNotes.trim().length < 10) {
      onNotify?.('Biên bản hậu kiểm bắt buộc tối thiểu 10 ký tự.', true);
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch(`/api/v1/break-glass/${session.id}/post-review`, {
        method: 'POST',
        body: JSON.stringify({
          postReviewStatus,
          postReviewNotes: postReviewNotes.trim()
        })
      });
      onNotify?.(`Đã hoàn tất hậu kiểm và đóng hồ sơ ${session.sessionNo}`);
      setPostReviewNotes('');
      await loadAll();
    } catch (err) {
      onNotify?.(err.message, true);
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyAuditChain = async () => {
    try {
      const res = await apiFetch('/api/v1/audit-logs/verify-chain');
      setChainStatus(res);
      onNotify?.(
        res.valid
          ? `Chuỗi băm SHA-256 hợp lệ (${res.hashedLogs}/${res.totalLogs} bản ghi)`
          : `Cảnh báo sai lệch chuỗi băm tại ID ${res.brokenAtId}`,
        !res.valid
      );
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  if (loading && !session) {
    return (
      <div className="card" data-no-row-detail="true">
        Đang tải hồ sơ nâng quyền khẩn cấp Break-Glass #{id}...
      </div>
    );
  }

  if (!session) {
    return (
      <div className="card" data-no-row-detail="true">
        <h2 className="card-title">Không tìm thấy phiên Break-Glass #{id}</h2>
        <p style={{ color: '#64748b' }}>
          Hồ sơ khẩn cấp không tồn tại hoặc không thuộc tổ chức đang chọn.
        </p>
        <button type="button" className="btn btn-primary" onClick={() => navigate('/break-glass')}>
          ← Quay lại Danh sách Break-Glass
        </button>
      </div>
    );
  }

  const isRejected = session.status === 'REJECTED';
  const currentStepIdx = BG_STEP_INDEX[session.status] ?? 0;
  const expiresMs = session.expiresAtUtc ? new Date(session.expiresAtUtc).getTime() : null;
  const activatedMs = session.activatedAtUtc ? new Date(session.activatedAtUtc).getTime() : null;
  const remainingMs = expiresMs !== null ? expiresMs - nowMs : null;
  const totalWindowMs = expiresMs !== null && activatedMs !== null
    ? Math.max(1, expiresMs - activatedMs)
    : Math.max(1, (session.durationMinutes || 120) * 60 * 1000);
  const remainingPct = remainingMs !== null
    ? Math.max(0, Math.min(100, Math.round((remainingMs / totalWindowMs) * 100)))
    : 0;
  const isEmergencyLive = session.status === 'ACTIVE_EMERGENCY';

  return (
    <div data-no-row-detail="true">
      {/* Header & Breadcrumb */}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-header" style={{ marginBottom: 12 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 12, color: '#64748b', marginBottom: 4 }}>
              <Link to="/break-glass" style={{ color: '#00703c', textDecoration: 'none', fontWeight: 600 }}>
                Nâng quyền Khẩn cấp Break-Glass
              </Link>{' '}
              / <span className="mono">{session.sessionNo}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>
                Hồ sơ Khẩn cấp {session.sessionNo}
              </h1>
              <span className={`badge ${STATUS_BADGE[session.status] || 'badge-slate'}`}>
                {translateBreakGlassStatus(session.status)}
              </span>
              <span className="badge badge-slate mono">Ticket: {session.incidentTicketNo}</span>
              <span className="badge badge-red">{roleDetail?.name || session.roleCode}</span>
              <span className="badge badge-blue">Phạm vi: {scopeUnit?.unitName || session.scopeUnitCode || 'Toàn hệ thống'}</span>
            </div>
            <div style={{ fontSize: 12.5, color: '#475569', marginTop: 4 }}>
              {STATUS_DESC[session.status] || session.status} · Khởi tạo lúc {fmtDate(session.createdAtUtc)}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm" onClick={() => navigate('/break-glass')}>
              ← Danh sách Break-Glass
            </button>
            <Link
              to={`/masters/users/${encodeURIComponent(session.userKey)}`}
              className="btn btn-sm btn-outline-teal"
              style={{ textDecoration: 'none' }}
            >
              Hồ sơ Nhân sự
            </Link>
            <Link
              to={`/masters/roles/${encodeURIComponent(session.roleCode)}`}
              className="btn btn-sm"
              style={{ textDecoration: 'none' }}
            >
              Vai trò {session.roleCode}
            </Link>
          </div>
        </div>

        {/* Lifecycle Stepper */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
            gap: 8,
            marginBottom: 14
          }}
        >
          {BG_STEPS.map((st, idx) => {
            const completed = !isRejected && (idx < currentStepIdx || (idx === 4 && currentStepIdx === 4));
            const active = !isRejected && idx === currentStepIdx && idx !== 4;
            const isDangerStep = active && st.key === 'ACTIVE_EMERGENCY';
            const metaText = st.key === 'REQUESTED'
              ? `${session.requestedBy || session.userKey} · ${fmtDate(session.createdAtUtc)}`
              : st.key === 'PENDING_L2'
                ? (session.firstApprover ? `${session.firstApprover} · ${fmtDate(session.firstApprovedAtUtc)}` : 'Chờ duyệt L1')
                : st.key === 'ACTIVE_EMERGENCY'
                  ? (session.secondApprover ? `${session.secondApprover} · ${fmtDate(session.activatedAtUtc)}` : 'Chờ duyệt L2')
                  : st.key === 'POST_REVIEW_PENDING'
                    ? (session.closedAtUtc ? `Thu hồi: ${fmtDate(session.closedAtUtc)}` : (session.expiresAtUtc ? `Hết hạn: ${fmtDate(session.expiresAtUtc)}` : 'Chưa kích hoạt'))
                    : (session.postReviewBy ? `${session.postReviewStatus} · ${session.postReviewBy}` : 'Chờ hậu kiểm 24h');

            return (
              <div
                key={st.key}
                style={{
                  border: `1px solid ${isDangerStep ? '#dc2626' : active ? '#d97706' : completed ? '#86efac' : '#e2e8f0'}`,
                  background: isDangerStep ? '#fef2f2' : active ? '#fffbeb' : completed ? '#f0fdf4' : '#f8fafc',
                  borderRadius: 8,
                  padding: '9px 11px',
                  minWidth: 0
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 700, color: isDangerStep ? '#b91c1c' : active ? '#b45309' : completed ? '#00703c' : '#475569' }}>
                  {completed ? '✓ ' : active ? '● ' : ''}{st.title}
                </div>
                <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>{st.desc}</div>
                <div className="mono" style={{ fontSize: 10.8, color: '#334155', marginTop: 4, overflowWrap: 'anywhere' }}>
                  {metaText}
                </div>
              </div>
            );
          })}
        </div>

        {/* KPI Row */}
        <div className="kpi-grid" style={{ marginBottom: 0 }}>
          <div className="kpi-card">
            <div className="kpi-label">Trạng thái TTL Khẩn cấp</div>
            <div
              className="kpi-value mono"
              style={{
                fontSize: 21,
                color: isEmergencyLive
                  ? (remainingMs !== null && remainingMs <= 0 ? '#dc2626' : '#b91c1c')
                  : '#0f172a'
              }}
            >
              {isEmergencyLive && remainingMs !== null
                ? (remainingMs > 0 ? formatCountdownMs(remainingMs) : '00:00:00 (HẾT HẠN)')
                : `${session.durationMinutes} phút`}
            </div>
            <div className="kpi-sub">
              {isEmergencyLive
                ? `Hết hạn tự thu hồi: ${fmtDate(session.expiresAtUtc)}`
                : session.closedAtUtc
                  ? `Đóng cửa sổ lúc: ${fmtDate(session.closedAtUtc)}`
                  : 'Giới hạn ISO 27001 (30–240 phút)'}
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">Đặc quyền Nâng cấp</div>
            <div className="kpi-value" style={{ fontSize: 21 }}>
              {elevatedPermissions.length} quyền
            </div>
            <div className="kpi-sub">
              {criticalPrivCount} quyền rủi ro cao / PII nhạy cảm · Hạn mức: {fmtMoney(roleDetail?.maxApprovalAmountVnd)}
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">Chuỗi Duyệt 2 Lớp (Dual)</div>
            <div className="kpi-value" style={{ fontSize: 16 }}>
              {session.firstApprover ? 'L1 ✓' : 'L1 ⏳'} · {session.secondApprover ? 'L2 ✓' : 'L2 ⏳'}
            </div>
            <div className="kpi-sub" style={{ overflowWrap: 'anywhere' }}>
              L1: {session.firstApprover || 'Chờ'} · L2: {session.secondApprover || 'Chờ'}
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">Hậu kiểm Bắt buộc</div>
            <div
              className="kpi-value"
              style={{
                fontSize: 20,
                color: session.postReviewStatus === 'PASSED'
                  ? '#00703c'
                  : session.postReviewStatus === 'VIOLATION'
                    ? '#dc2626'
                    : '#d97706'
              }}
            >
              {session.postReviewStatus || (session.status === 'POST_REVIEW_PENDING' ? 'CẦN HẬU KIỂM' : 'CHƯA ĐẾN BƯỚC')}
            </div>
            <div className="kpi-sub">
              {session.postReviewBy ? `Thẩm định bởi ${session.postReviewBy}` : `${audits.length} bản ghi nhật ký liên quan`}
            </div>
          </div>
        </div>
      </div>

      {/* Dossier + Live TTL & Revoke/Close Actions */}
      <div className="grid-2" style={{ marginBottom: 16 }}>
        {/* Left: Emergency Elevation Dossier & Incident Justification */}
        <div className="card" style={{ marginBottom: 0 }}>
          <div className="card-header">
            <h2 className="card-title">Hồ sơ Sự cố ITSM &amp; Giải trình Nâng quyền Khẩn cấp</h2>
          </div>

          <div style={{ display: 'grid', gap: 12 }}>
            <div style={{ padding: 12, borderRadius: 8, background: '#fef2f2', border: '1px solid #fecaca' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 6 }}>
                <span style={{ fontSize: 11.5, fontWeight: 700, color: '#991b1b', textTransform: 'uppercase' }}>
                  Mã Sự cố ITSM (Incident Ticket)
                </span>
                <span className="badge badge-red mono" style={{ fontSize: 12 }}>{session.incidentTicketNo}</span>
              </div>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: '#7f1d1d', marginBottom: 4 }}>
                Lý do &amp; Phạm vi xử lý khẩn cấp:
              </div>
              <div style={{ fontSize: 13, color: '#0f172a', whiteSpace: 'pre-wrap' }}>
                {session.reason || '—'}
              </div>
            </div>

            <div style={{ padding: 12, borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: 6 }}>
                Nhân sự Nhận Đặc quyền &amp; Phạm vi Áp dụng
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6, fontSize: 12 }}>
                <div>
                  <strong>Người nhận quyền:</strong>{' '}
                  <Link to={`/masters/users/${encodeURIComponent(session.userKey)}`} className="mono" style={{ color: '#00703c', fontWeight: 700, textDecoration: 'none' }}>
                    {session.userKey}
                  </Link>
                </div>
                <div><strong>Họ tên / Chức danh:</strong> {targetUser ? `${targetUser.fullName} (${targetUser.jobTitle || '—'})` : '—'}</div>
                <div><strong>Người khởi tạo:</strong> <span className="mono">{session.requestedBy || '—'}</span></div>
                <div><strong>Đơn vị nhân sự:</strong> <span className="mono">{targetUser?.departmentUnitCode || '—'}</span></div>
                <div><strong>Phạm vi (Scope):</strong> <span className="mono" style={{ fontWeight: 700 }}>{session.scopeUnitCode || 'ALL (Toàn tập đoàn)'}</span></div>
                <div><strong>Tên đơn vị Scope:</strong> {scopeUnit ? `${scopeUnit.unitName} (${scopeUnit.unitType})` : (session.scopeUnitCode || 'Không giới hạn')}</div>
                <div><strong>MFA tài khoản:</strong> <span className={`badge ${targetUser?.mfaEnabled === false ? 'badge-red' : 'badge-green'}`}>{targetUser?.mfaEnabled === false ? 'OFF' : 'ON'}</span></div>
                <div><strong>Vai trò đặc quyền:</strong> <span className="badge badge-red mono">{session.roleCode}</span></div>
              </div>
            </div>

            <div style={{ padding: 12, borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', marginBottom: 6 }}>
                Chuỗi Phê duyệt Độc lập (ISO 27001 A.8.2 Dual-Approval)
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6, fontSize: 12 }}>
                <div><strong>Duyệt Cấp 1 (L1):</strong> <span className="mono">{session.firstApprover || 'Chờ phê duyệt'}</span></div>
                <div><strong>Thời điểm L1:</strong> {fmtDate(session.firstApprovedAtUtc)}</div>
                <div><strong>Đồng duyệt Cấp 2 (L2):</strong> <span className="mono">{session.secondApprover || 'Chờ phê duyệt'}</span></div>
                <div><strong>Thời điểm L2:</strong> {fmtDate(session.secondApprovedAtUtc)}</div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Live TTL Countdown & Control Actions */}
        <div className="card" style={{ marginBottom: 0 }}>
          <div className="card-header">
            <h2 className="card-title">Đồng hồ TTL Thời gian thực &amp; Điều khiển Phiên / Đóng Hậu kiểm</h2>
          </div>

          {/* Live TTL Panel */}
          <div
            style={{
              padding: 13,
              borderRadius: 8,
              background: isEmergencyLive ? '#fef2f2' : session.status === 'POST_REVIEW_PENDING' ? '#fffbeb' : '#f8fafc',
              border: `1px solid ${isEmergencyLive ? '#f87171' : session.status === 'POST_REVIEW_PENDING' ? '#fcd34d' : '#e2e8f0'}`,
              marginBottom: 14
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
                  {isEmergencyLive ? 'ĐỒNG HỒ ĐẾM NGƯỢC TỰ THU HỒI (LIVE TTL)' : 'THỜI LƯỢNG & MỐC HẾT HẠN PHIÊN'}
                </div>
                <div
                  className="mono"
                  style={{
                    fontSize: 24,
                    fontWeight: 800,
                    marginTop: 2,
                    color: isEmergencyLive ? '#dc2626' : '#0f172a'
                  }}
                >
                  {isEmergencyLive && remainingMs !== null
                    ? (remainingMs > 0 ? formatCountdownMs(remainingMs) : 'ĐÃ HẾT HẠN — CHỜ THU HỒI')
                    : session.status === 'POST_REVIEW_PENDING'
                      ? 'Đã kết thúc cửa sổ — Chờ hậu kiểm'
                      : session.status === 'AUDITED_CLOSED'
                        ? 'Đã đóng & Hậu kiểm PASSED'
                        : session.status === 'VIOLATION_FLAGGED'
                          ? 'Đã đóng & Gắn cờ VIOLATION'
                          : session.status === 'REJECTED'
                            ? 'Đã hủy / Từ chối'
                            : `${session.durationMinutes} phút (chưa kích hoạt)`}
                </div>
              </div>
              <span className={`badge ${STATUS_BADGE[session.status] || 'badge-slate'}`}>{translateBreakGlassStatus(session.status)}</span>
            </div>

            {isEmergencyLive && (
              <div style={{ height: 7, background: '#fee2e2', borderRadius: 99, overflow: 'hidden', marginTop: 8 }}>
                <div
                  style={{
                    width: `${remainingPct}%`,
                    height: '100%',
                    background: remainingPct <= 20 ? '#dc2626' : '#ea580c',
                    transition: 'width 0.5s linear'
                  }}
                />
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6, marginTop: 10, fontSize: 12 }}>
              <div><strong>Thời lượng cấp:</strong> {session.durationMinutes} phút</div>
              <div><strong>Kích hoạt lúc:</strong> {fmtDate(session.activatedAtUtc)}</div>
              <div><strong>Hết hạn tự thu hồi:</strong> {fmtDate(session.expiresAtUtc)}</div>
              <div><strong>Thu hồi / Đóng lúc:</strong> {fmtDate(session.closedAtUtc)}</div>
            </div>
          </div>

          {/* Stage-specific Inline Action Forms */}
          {session.status === 'REQUESTED' && (
            <form onSubmit={handleApproveL1} style={{ display: 'grid', gap: 10 }}>
              <div className="form-field">
                <label>Ghi chú Phê duyệt Cấp 1 (L1)</label>
                <textarea
                  className="textarea"
                  rows={2}
                  value={l1Comment}
                  onChange={(e) => setL1Comment(e.target.value)}
                  placeholder="Xác nhận sự cố ITSM hợp lệ, chuyển sang Đồng phê duyệt Cấp 2..."
                />
              </div>
              <div className="form-field">
                <label>Lý do hủy / từ chối (nếu từ chối)</label>
                <input
                  className="input"
                  value={revokeReason}
                  onChange={(e) => setRevokeReason(e.target.value)}
                  placeholder="Nhập lý do từ chối nếu không chấp thuận..."
                />
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  Phê duyệt Cấp 1 (L1)
                </button>
                <button type="button" className="btn btn-danger" disabled={submitting} onClick={handleRevoke}>
                  Từ chối &amp; Hủy yêu cầu
                </button>
              </div>
            </form>
          )}

          {session.status === 'PENDING_L2' && (
            <form onSubmit={handleApproveL2} style={{ display: 'grid', gap: 10 }}>
              <div className="form-field">
                <label>Người Đồng phê duyệt Cấp 2 (Khác L1 và Người nhận quyền) *</label>
                <select
                  className="select"
                  required
                  value={coApprover}
                  onChange={(e) => setCoApprover(e.target.value)}
                >
                  <option value="">-- Chọn người đồng phê duyệt Cấp 2 --</option>
                  {directoryUsers
                    .filter((u) => u.userKey !== session.firstApprover && u.userKey !== session.userKey)
                    .map((u) => (
                      <option key={u.userKey} value={u.userKey}>
                        {userOptionLabel(u)}
                      </option>
                    ))}
                </select>
              </div>
              <div className="form-field">
                <label>Ghi chú kích hoạt phiên khẩn cấp</label>
                <input
                  className="input"
                  value={l2Comment}
                  onChange={(e) => setL2Comment(e.target.value)}
                  placeholder="Xác nhận đối chiếu Ticket ITSM & bật đồng hồ tự thu hồi"
                />
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  Xác nhận Dual-Approve L2 &amp; Kích hoạt
                </button>
                <button type="button" className="btn btn-danger" disabled={submitting} onClick={handleRevoke}>
                  Hủy phiên
                </button>
              </div>
            </form>
          )}

          {session.status === 'ACTIVE_EMERGENCY' && (
            <div style={{ display: 'grid', gap: 10 }}>
              <div className="form-field">
                <label>Lý do thu hồi sớm / đóng cửa sổ khẩn cấp</label>
                <textarea
                  className="textarea"
                  rows={2}
                  value={revokeReason}
                  onChange={(e) => setRevokeReason(e.target.value)}
                  placeholder="VD: Đã xử lý xong sự cố ITSM, thu hồi đặc quyền sớm để chuyển hậu kiểm..."
                />
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-danger" disabled={submitting} onClick={handleRevoke}>
                  Thu hồi đặc quyền ngay &amp; Chuyển Hậu kiểm
                </button>
              </div>
            </div>
          )}

          {session.status === 'POST_REVIEW_PENDING' && (
            <form onSubmit={handlePostReview} style={{ display: 'grid', gap: 10 }}>
              <div className="form-field">
                <label>Kết luận Hậu kiểm Bắt buộc *</label>
                <select
                  className="select"
                  value={postReviewStatus}
                  onChange={(e) => setPostReviewStatus(e.target.value)}
                >
                  <option value="PASSED">PASSED — Hợp lệ, khớp biên bản sự cố &amp; nhật ký Audit</option>
                  <option value="VIOLATION">VIOLATION — Phát hiện thao tác vượt phạm vi / sai quy trình</option>
                </select>
              </div>
              <div className="form-field">
                <label>Biên bản Hậu kiểm Chi tiết (tối thiểu 10 ký tự) *</label>
                <textarea
                  className="textarea"
                  rows={3}
                  required
                  minLength={10}
                  value={postReviewNotes}
                  onChange={(e) => setPostReviewNotes(e.target.value)}
                  placeholder="Ghi nhận kết quả đối chiếu Audit Log SHA-256 trong cửa sổ khẩn cấp với Ticket ITSM..."
                />
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  Hoàn tất Hậu kiểm &amp; Đóng hồ sơ
                </button>
              </div>
            </form>
          )}

          {['AUDITED_CLOSED', 'VIOLATION_FLAGGED', 'REJECTED'].includes(session.status) && (
            <div
              style={{
                padding: 12,
                borderRadius: 8,
                background: session.status === 'AUDITED_CLOSED' ? '#ecfdf5' : session.status === 'VIOLATION_FLAGGED' ? '#fef2f2' : '#f8fafc',
                border: `1px solid ${session.status === 'AUDITED_CLOSED' ? '#86efac' : session.status === 'VIOLATION_FLAGGED' ? '#fecaca' : '#e2e8f0'}`
              }}
            >
              <div style={{ fontWeight: 700, marginBottom: 4 }}>
                {session.status === 'REJECTED'
                  ? 'Hồ sơ đã bị hủy / từ chối trước khi kích hoạt'
                  : `Biên bản Hậu kiểm đã chốt: ${session.postReviewStatus || session.status}`}
              </div>
              {session.postReviewBy && (
                <div style={{ fontSize: 12, color: '#475569', marginBottom: 4 }}>
                  Người thẩm định: <span className="mono">{session.postReviewBy}</span> · Lúc {fmtDate(session.postReviewAtUtc)}
                </div>
              )}
              {session.postReviewNotes && (
                <div style={{ fontSize: 12.5, color: '#0f172a', whiteSpace: 'pre-wrap' }}>
                  {session.postReviewNotes}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Elevated Privileges Granted */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              Danh mục Đặc quyền được Nâng cấp ({elevatedPermissions.length} quyền hiệu lực của {session.roleCode})
            </h2>
            <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
              Vai trò: <strong>{roleDetail?.name || session.roleCode}</strong> ({translateSeverity(roleDetail?.riskLevel || 'HIGH')})
              {ancestorCodes.length > 0 ? ` · Bao gồm quyền kế thừa từ: ${ancestorCodes.join(' → ')}` : ' · Vai trò độc lập'}
            </div>
          </div>
          <Link
            to={`/masters/roles/${encodeURIComponent(session.roleCode)}`}
            className="btn btn-sm btn-outline-teal"
            style={{ textDecoration: 'none' }}
          >
            Xem Hồ sơ Vai trò →
          </Link>
        </div>

        <div className="toolbar">
          <div className="toolbar-left">
            <input
              className="input"
              style={{ minWidth: 230 }}
              placeholder="Tìm mã đặc quyền, mô tả, PII..."
              value={permQuery}
              onChange={(e) => setPermQuery(e.target.value)}
            />
            <select className="select" value={permModule} onChange={(e) => setPermModule(e.target.value)}>
              <option value="">Tất cả phân hệ ({permModules.length})</option>
              {permModules.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
          <span style={{ fontSize: 12, color: '#64748b' }}>
            Hiển thị {filteredPermissions.length} / {elevatedPermissions.length} đặc quyền
          </span>
        </div>

        <div className="table-wrap" data-no-row-detail="true">
          <table>
            <thead>
              <tr>
                <th>Mã quyền</th>
                <th>Mô tả đặc quyền</th>
                <th>Phân hệ</th>
                <th>Hành động</th>
                <th>Phân loại Dữ liệu (PII)</th>
                <th>Điểm rủi ro</th>
                <th>Nguồn cấp</th>
              </tr>
            </thead>
            <tbody>
              {filteredPermissions.map((p) => {
                const up = String(p.code).toUpperCase();
                const isDirect = directGrantSet.has(up);
                const isInherited = inheritedGrantSet.has(up);
                return (
                  <tr key={p.code}>
                    <td className="mono" style={{ fontWeight: 700 }}>{p.code}</td>
                    <td>{p.name}</td>
                    <td><span className="badge badge-blue">{p.module || 'General'}</span></td>
                    <td className="mono">{p.actionVerb || 'VIEW'}</td>
                    <td>
                      <span className={`badge ${riskBadgeClass(p.dataClassification)}`}>
                        {translatePiiClass(p.dataClassification)}
                      </span>
                    </td>
                    <td className="mono">{p.riskScore ?? 0}</td>
                    <td>
                      {isDirect ? <span className="badge badge-red">Đặc quyền trực tiếp</span> : null}{' '}
                      {isInherited ? <span className="badge badge-amber">Kế thừa cha</span> : null}
                    </td>
                  </tr>
                );
              })}
              {filteredPermissions.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', color: '#64748b', padding: 16 }}>
                    Không có đặc quyền nào khớp bộ lọc hiện tại.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mandatory Post-Incident Audit Trail */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">
              Nhật ký Hậu kiểm Bắt buộc (Post-Incident Audit Trail · {audits.length} bản ghi)
            </h2>
            <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
              Gồm toàn bộ sự kiện Break-Glass của <span className="mono">{session.sessionNo}</span> và thao tác của <span className="mono">{session.userKey}</span> trong cửa sổ khẩn cấp
            </div>
            {chainStatus && (
              <div style={{ marginTop: 6 }}>
                <span className={`badge ${chainStatus.valid ? 'badge-green' : 'badge-red'}`}>
                  {chainStatus.status} · Đã kiểm chứng {chainStatus.hashedLogs}/{chainStatus.totalLogs} bản ghi SHA-256
                </span>
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm btn-outline-teal" onClick={handleVerifyAuditChain}>
              Kiểm chứng Chuỗi băm SHA-256
            </button>
            <Link to="/audit-logs" className="btn btn-sm" style={{ textDecoration: 'none' }}>
              Mở Toàn bộ Audit →
            </Link>
          </div>
        </div>

        <div className="table-wrap" data-no-row-detail="true">
          <table>
            <thead>
              <tr>
                <th>Thời điểm</th>
                <th>Hành động</th>
                <th>Tác nhân</th>
                <th>Đối tượng</th>
                <th>Chi tiết</th>
                <th>Kết quả</th>
                <th>SHA-256 Hash</th>
              </tr>
            </thead>
            <tbody>
              {audits.map((a, idx) => (
                <tr key={a.id ?? idx} style={a._inWindow ? { background: '#fffbeb' } : undefined}>
                  <td style={{ whiteSpace: 'nowrap', fontSize: 12 }}>{fmtDate(a.createdAt || a.createdAtUtc)}</td>
                  <td>
                    <span className="badge badge-blue mono">{a.action}</span>
                    {a._inWindow ? (
                      <div style={{ fontSize: 10.5, color: '#b45309', marginTop: 2 }}>Trong cửa sổ khẩn cấp</div>
                    ) : null}
                  </td>
                  <td className="mono">{a.actor || 'system'}</td>
                  <td className="mono">{a.target || '—'}</td>
                  <td>{a.detail || '—'}</td>
                  <td>
                    <span className={`badge ${a.allowed === false ? 'badge-red' : 'badge-green'}`}>
                      {a.allowed === false ? 'DENY / REVOKED' : 'ALLOW'}
                    </span>
                  </td>
                  <td className="mono" style={{ fontSize: 11, color: '#64748b' }}>
                    {a.entryHash ? `${String(a.entryHash).slice(0, 12)}…` : '—'}
                  </td>
                </tr>
              ))}
              {audits.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', color: '#64748b', padding: 18 }}>
                    Chưa có bản ghi nhật ký kiểm toán nào cho phiên {session.sessionNo}.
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
