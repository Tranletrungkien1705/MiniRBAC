import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch, exportTablePdf, exportTableXlsx } from '../api';
import { ModalBackdrop } from '../components/BackdropOverlay';
import { DataToolbar } from '../components/DataToolbar';
import { useVinaPageExport } from '../vinacore-ui';
import {
  subscribeRbacRealtime,
  translateBreakGlassStatus,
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

export function BreakGlassPage({ onNotify }) {
  const navigate = useNavigate();
  const [data, setData] = useState({ items: [], total: 0, page: 1, pageSize: 15, totalPages: 1, summary: {} });
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [roles, setRoles] = useState([]);
  const [scopes, setScopes] = useState([]);
  const [users, setUsers] = useState([]);
  const [showCreate, setShowCreate] = useState(false);
  const [l2Target, setL2Target] = useState(null);
  const [coApprover, setCoApprover] = useState('hanh.vu@vinacore.vn');
  const [l2Comment, setL2Comment] = useState('');
  const [postTarget, setPostTarget] = useState(null);
  const [postForm, setPostForm] = useState({ postReviewStatus: 'PASSED', postReviewNotes: '' });
  const [form, setForm] = useState({
    userKey: 'dung.pham@vinacore.vn',
    roleCode: 'ACCOUNTANT',
    scopeUnitCode: 'SR_HANOI',
    incidentTicketNo: '',
    durationMinutes: 120,
    reason: ''
  });

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams({
        q,
        status: statusFilter,
        page: String(page),
        pageSize: String(pageSize)
      });
      const res = await apiFetch(`/api/v1/break-glass?${qs}`);
      setData(res);
    } catch (err) {
      onNotify?.(err.message, true);
    }
  }, [q, statusFilter, page, pageSize, onNotify]);

  useEffect(() => {
    load();
    return subscribeRbacRealtime((evt) => {
      if (!evt?.type || evt.type.startsWith('break_glass') || evt.type === 'broadcast') {
        load();
      }
    });
  }, [load]);

  const roleNameMap = useMemo(() => {
    const m = {};
    for (const r of roles) m[r.code] = r.name || r.code;
    return m;
  }, [roles]);

  const userNameMap = useMemo(() => {
    const m = {};
    for (const u of users) m[u.userKey] = u.fullName || u.userKey;
    return m;
  }, [users]);

  const scopeNameMap = useMemo(() => {
    const m = {};
    for (const s of scopes) m[s.unitCode] = s.unitName || s.unitCode;
    return m;
  }, [scopes]);

  useEffect(() => {
    Promise.all([
      apiFetch('/api/roles'),
      apiFetch('/api/v1/scopes?page=1&pageSize=50'),
      apiFetch('/api/v1/users-directory?page=1&pageSize=50')
    ]).then(([r, s, u]) => {
      const roleList = (r.items || []).filter((x) => x.allowBreakGlass || x.riskLevel === 'HIGH' || x.riskLevel === 'CRITICAL');
      setRoles(roleList);
      setScopes(s.items || []);
      setUsers(u.items || []);
    }).catch(() => {});
  }, []);

  const createSession = async (e) => {
    e.preventDefault();
    try {
      const created = await apiFetch('/api/v1/break-glass', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          durationMinutes: Number(form.durationMinutes) || 120
        })
      });
      onNotify?.(`Đã mở yêu cầu Break-Glass ${created.sessionNo}`);
      setShowCreate(false);
      setForm({ ...form, incidentTicketNo: '', reason: '' });
      await load();
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  const approveL1 = async (id) => {
    try {
      await apiFetch(`/api/v1/break-glass/${id}/approve-l1`, {
        method: 'POST',
        body: JSON.stringify({ comment: 'Phê duyệt Cấp 1 — xác nhận đúng sự cố khẩn cấp' })
      });
      onNotify?.('Đã phê duyệt Cấp 1, chuyển sang chờ Đồng phê duyệt Cấp 2');
      await load();
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  const submitL2 = async (e) => {
    e.preventDefault();
    if (!l2Target) return;
    try {
      await apiFetch(`/api/v1/break-glass/${l2Target.id}/approve-l2`, {
        method: 'POST',
        body: JSON.stringify({
          comment: l2Comment || 'Đồng phê duyệt Cấp 2 & kích hoạt phiên khẩn cấp',
          coApproverUserKey: coApprover || null
        })
      });
      onNotify?.(`Đã kích hoạt phiên khẩn cấp ${l2Target.sessionNo} (${l2Target.durationMinutes} phút)`);
      setL2Target(null);
      setL2Comment('');
      await load();
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  const revokeEarly = async (bg) => {
    if (!window.confirm(`Thu hồi khẩn cấp phiên ${bg.sessionNo} và chuyển sang hàng đợi hậu kiểm?`)) return;
    try {
      await apiFetch(`/api/v1/break-glass/${bg.id}/revoke`, {
        method: 'POST',
        body: JSON.stringify({ comment: 'Thu hồi sớm sau khi xử lý xong sự cố' })
      });
      onNotify?.(`Đã thu hồi ${bg.sessionNo}`);
      await load();
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  const submitPostReview = async (e) => {
    e.preventDefault();
    if (!postTarget) return;
    try {
      await apiFetch(`/api/v1/break-glass/${postTarget.id}/post-review`, {
        method: 'POST',
        body: JSON.stringify(postForm)
      });
      onNotify?.(`Đã hoàn tất hậu kiểm phiên ${postTarget.sessionNo}`);
      setPostTarget(null);
      setPostForm({ postReviewStatus: 'PASSED', postReviewNotes: '' });
      await load();
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  const sum = data.summary || {};

  useVinaPageExport({
    title: 'Nâng quyền Khẩn cấp Break-Glass',
    onExportExcel: () => exportTableXlsx(
      'Hồ sơ Nâng quyền Khẩn cấp Break-Glass (Time-Boxed & Hậu kiểm)',
      'BreakGlass',
      ['Mã phiên', 'Ticket ITSM', 'Nhân sự', 'Vai trò', 'Đơn vị', 'Thời lượng', 'L1 duyệt', 'L2 duyệt', 'Trạng thái', 'Hậu kiểm', 'Lý do'],
      (data.items || []).map((bg) => [
        bg.sessionNo, bg.incidentTicketNo, userNameMap[bg.userKey] || bg.userKey, roleNameMap[bg.roleCode] || bg.roleCode,
        bg.scopeUnitCode ? (scopeNameMap[bg.scopeUnitCode] || bg.scopeUnitCode) : 'Toàn hệ thống',
        `${bg.durationMinutes} phút`, bg.firstApprover || 'Chờ duyệt', bg.secondApprover || 'Chờ duyệt',
        translateBreakGlassStatus(bg.status), translatePostReview(bg.postReviewStatus), bg.reason || ''
      ]),
      'nang-quyen-khan-cap-break-glass',
      `Đang khẩn cấp: ${sum.activeEmergency || 0} · Chờ hậu kiểm: ${sum.postReviewPending || 0} · Tổng: ${sum.total || 0}`
    ),
    onExportPdf: () => exportTablePdf(
      'HỒ SƠ NÂNG QUYỀN KHẨN CẤP BREAK-GLASS (ISO 27001 A.8.2)',
      `Đang khẩn cấp: ${sum.activeEmergency || 0} | Chờ hậu kiểm: ${sum.postReviewPending || 0} | Tổng: ${sum.total || 0}`,
      ['Mã phiên', 'Ticket', 'Nhân sự', 'Vai trò / Đơn vị', 'Thời lượng', 'L1 / L2', 'Trạng thái', 'Hậu kiểm'],
      (data.items || []).map((bg) => [
        bg.sessionNo, bg.incidentTicketNo, userNameMap[bg.userKey] || bg.userKey,
        `${roleNameMap[bg.roleCode] || bg.roleCode} (${bg.scopeUnitCode ? (scopeNameMap[bg.scopeUnitCode] || bg.scopeUnitCode) : 'Toàn hệ thống'})`,
        `${bg.durationMinutes}p`, `${bg.firstApprover || '—'} / ${bg.secondApprover || '—'}`, translateBreakGlassStatus(bg.status), translatePostReview(bg.postReviewStatus)
      ]),
      true,
      'nang-quyen-khan-cap-break-glass'
    )
  }, [data, sum]);

  return (
    <div>
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Chờ Duyệt L1 / L2</div>
          <div className="kpi-value" style={{ color: '#d97706' }}>{(sum.requested || 0) + (sum.pendingL2 || 0)}</div>
          <div className="kpi-sub">L1: {sum.requested || 0} · L2: {sum.pendingL2 || 0} (Dual Approval)</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Đang Khẩn cấp (Live)</div>
          <div className="kpi-value" style={{ color: '#dc2626' }}>{sum.activeEmergency || 0}</div>
          <div className="kpi-sub">Giới hạn tối đa 2–4 giờ (tự thu hồi)</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Chờ Hậu kiểm Bắt buộc</div>
          <div className="kpi-value" style={{ color: '#b45309' }}>{sum.postReviewPending || 0}</div>
          <div className="kpi-sub">Cần đối chiếu nhật ký kiểm toán trong 24 giờ</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Đã Hậu kiểm &amp; Đóng</div>
          <div className="kpi-value" style={{ color: '#059669' }}>{sum.auditedClosed || 0}</div>
          <div className="kpi-sub">Tổng {sum.total || 0} hồ sơ Break-Glass</div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Nâng quyền Khẩn cấp Break-Glass (Time-Boxed 2–4h · Dual Approval · Hậu kiểm)</h2>
            <div style={{ fontSize: 12, color: '#475569', marginTop: 2 }}>
              Chuẩn ISO 27001 A.8.2: Bắt buộc Ticket sự cố ITSM, 2 người duyệt độc lập, tự thu hồi hết giờ &amp; hậu kiểm bắt buộc
            </div>
          </div>
        </div>

        <DataToolbar
          searchValue={q}
          onSearchChange={(val) => { setQ(val); setPage(1); }}
          searchPlaceholder="Tìm mã phiên, ticket, nhân sự, vai trò..."
          page={data.page}
          totalPages={data.totalPages}
          total={data.total}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(sz) => { setPageSize(sz); setPage(1); }}
          onCreate={() => setShowCreate(true)}
          createLabel="+ Yêu cầu Break-Glass"
          onNotify={onNotify}
          extraFilters={(
            <select className="select" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
              <option value="">Tất cả trạng thái</option>
              <option value="REQUESTED">Chờ duyệt Cấp 1</option>
              <option value="PENDING_L2">Chờ đồng duyệt Cấp 2</option>
              <option value="ACTIVE_EMERGENCY">Đang kích hoạt khẩn cấp</option>
              <option value="POST_REVIEW_PENDING">Chờ hậu kiểm bắt buộc</option>
              <option value="AUDITED_CLOSED">Đã hậu kiểm &amp; Đóng</option>
              <option value="VIOLATION_FLAGGED">Phát hiện vi phạm hậu kiểm</option>
            </select>
          )}
        />

        <div className="table-wrap" data-no-row-detail="true">
          <table>
            <thead>
              <tr>
                <th>Mã phiên / Ticket</th>
                <th>Nhân sự &amp; Lý do</th>
                <th>Vai trò / Scope</th>
                <th>Thời lượng / Hết hạn</th>
                <th>Phê duyệt 2 lớp (Dual)</th>
                <th>Trạng thái</th>
                <th>Hậu kiểm</th>
                <th>Hành động</th>
              </tr>
            </thead>
            <tbody>
              {(data.items || []).map((bg) => (
                <tr
                  key={bg.id}
                  style={{ cursor: 'pointer' }}
                  onClick={() => navigate(`/break-glass/${bg.id}`)}
                >
                  <td>
                    <div className="mono" style={{ fontWeight: 700, color: '#00703c' }}>{bg.sessionNo}</div>
                    <span className="badge badge-slate">{bg.incidentTicketNo}</span>
                  </td>
                  <td style={{ minWidth: 200 }}>
                    <div style={{ fontWeight: 700 }}>{userNameMap[bg.userKey] || bg.userKey}</div>
                    <div style={{ fontSize: 11.5, color: '#64748b' }}>{bg.userKey}</div>
                    <div style={{ fontSize: 11.5, color: '#475569' }}>{bg.reason}</div>
                  </td>
                  <td>
                    <span className="badge badge-red">{roleNameMap[bg.roleCode] || bg.roleCode}</span>{' '}
                    <span style={{ fontSize: 11.5, color: '#475569' }}>
                      {bg.scopeUnitCode ? (scopeNameMap[bg.scopeUnitCode] || bg.scopeUnitCode) : 'Toàn hệ thống'}
                    </span>
                  </td>
                  <td className="mono" style={{ fontSize: 11.5 }}>
                    <div>{bg.durationMinutes} phút</div>
                    <div style={{ color: '#64748b' }}>
                      {bg.expiresAtUtc ? new Date(bg.expiresAtUtc).toLocaleString('vi-VN') : 'Chưa kích hoạt'}
                    </div>
                  </td>
                  <td style={{ fontSize: 11.5 }}>
                    <div><strong>Cấp 1:</strong> {bg.firstApprover ? (userNameMap[bg.firstApprover] || bg.firstApprover) : 'Chờ duyệt'}</div>
                    <div><strong>Cấp 2:</strong> {bg.secondApprover ? (userNameMap[bg.secondApprover] || bg.secondApprover) : 'Chờ duyệt'}</div>
                  </td>
                  <td>
                    <span className={`badge ${STATUS_BADGE[bg.status] || 'badge-slate'}`}>{translateBreakGlassStatus(bg.status)}</span>
                  </td>
                  <td style={{ fontSize: 11.5 }}>
                    {bg.postReviewStatus ? (
                      <>
                        <span className={`badge ${bg.postReviewStatus === 'PASSED' ? 'badge-green' : 'badge-red'}`}>
                          {translatePostReview(bg.postReviewStatus)}
                        </span>
                        <div style={{ color: '#475569', marginTop: 2 }}>{userNameMap[bg.postReviewBy] || bg.postReviewBy}</div>
                      </>
                    ) : (
                      <span style={{ color: '#64748b' }}>Chưa hậu kiểm</span>
                    )}
                  </td>
                  <td onClick={(e) => e.stopPropagation()}>
                    <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-teal"
                        onClick={() => navigate(`/break-glass/${bg.id}`)}
                      >
                        Chi tiết
                      </button>
                      {bg.status === 'REQUESTED' && (
                        <>
                          <button type="button" className="btn btn-sm btn-primary" onClick={() => approveL1(bg.id)}>Duyệt L1</button>
                          <button type="button" className="btn btn-sm btn-danger" onClick={() => revokeEarly(bg)}>Từ chối</button>
                        </>
                      )}
                      {bg.status === 'PENDING_L2' && (
                        <>
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => {
                              const fallbackCo = bg.firstApprover === 'hanh.vu@vinacore.vn' ? 'minh.ngo@vinacore.vn' : 'hanh.vu@vinacore.vn';
                              setCoApprover(fallbackCo);
                              setL2Target(bg);
                            }}
                          >
                            Duyệt L2 &amp; Bật
                          </button>
                          <button type="button" className="btn btn-sm btn-danger" onClick={() => revokeEarly(bg)}>Hủy</button>
                        </>
                      )}
                      {bg.status === 'ACTIVE_EMERGENCY' && (
                        <button type="button" className="btn btn-sm btn-danger" onClick={() => revokeEarly(bg)}>Thu hồi ngay</button>
                      )}
                      {bg.status === 'POST_REVIEW_PENDING' && (
                        <button type="button" className="btn btn-sm btn-primary" onClick={() => setPostTarget(bg)}>
                          Hậu kiểm bắt buộc
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {(data.items || []).length === 0 && (
                <tr><td colSpan={8} style={{ textAlign: 'center', color: '#64748b' }}>Chưa có phiên Break-Glass nào phù hợp.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showCreate && (
        <ModalBackdrop
          className="modal-backdrop"
          onClose={() => setShowCreate(false)}
          label="Mở Yêu cầu Nâng quyền Khẩn cấp Break-Glass"
        >
          <div className="modal-card">
            <h3 style={{ marginTop: 0 }}>Mở Yêu cầu Nâng quyền Khẩn cấp (Break-Glass)</h3>
            <form onSubmit={createSession} className="form-grid">
              <div className="form-field">
                <label>Nhân sự nhận quyền *</label>
                <select
                  className="select"
                  required
                  value={form.userKey}
                  onChange={(e) => setForm({ ...form, userKey: e.target.value })}
                >
                  <option value="">-- Chọn nhân sự nhận quyền --</option>
                  {users.map((u) => (
                    <option key={u.userKey} value={u.userKey}>
                      {userOptionLabel(u)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label>Vai trò đặc quyền *</label>
                <select className="select" required value={form.roleCode} onChange={(e) => setForm({ ...form, roleCode: e.target.value })}>
                  {roles.map((r) => <option key={r.code} value={r.code}>{r.name || r.code} ({translateSeverity(r.riskLevel)})</option>)}
                </select>
              </div>
              <div className="form-field">
                <label>Mã sự cố ITSM (Incident Ticket) *</label>
                <input
                  className="input"
                  required
                  value={form.incidentTicketNo}
                  onChange={(e) => setForm({ ...form, incidentTicketNo: e.target.value })}
                  placeholder="INC-9055"
                />
              </div>
              <div className="form-field">
                <label>Thời lượng giới hạn (30–240 phút) *</label>
                <select className="select" value={form.durationMinutes} onChange={(e) => setForm({ ...form, durationMinutes: Number(e.target.value) })}>
                  <option value={120}>120 phút (2 giờ)</option>
                  <option value={180}>180 phút (3 giờ)</option>
                  <option value={240}>240 phút (4 giờ tối đa)</option>
                  <option value={60}>60 phút (1 giờ)</option>
                </select>
              </div>
              <div className="form-field full">
                <label>Phạm vi đơn vị (Scope)</label>
                <select className="select" value={form.scopeUnitCode} onChange={(e) => setForm({ ...form, scopeUnitCode: e.target.value })}>
                  <option value="">Toàn tập đoàn (ALL)</option>
                  {scopes.map((s) => <option key={s.unitCode} value={s.unitCode}>{s.unitCode} — {s.unitName}</option>)}
                </select>
              </div>
              <div className="form-field full">
                <label>Lý do sự cố khẩn cấp (tối thiểu 10 ký tự) *</label>
                <textarea
                  className="textarea"
                  rows={3}
                  required
                  minLength={10}
                  value={form.reason}
                  onChange={(e) => setForm({ ...form, reason: e.target.value })}
                  placeholder="Mô tả sự cố P1 và phạm vi thao tác cần thực hiện..."
                />
              </div>
              <div className="form-field full" style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn" onClick={() => setShowCreate(false)}>Hủy</button>
                <button type="submit" className="btn btn-primary">Gửi yêu cầu Dual-Approval</button>
              </div>
            </form>
          </div>
        </ModalBackdrop>
      )}

      {l2Target && (
        <ModalBackdrop
          className="modal-backdrop"
          onClose={() => setL2Target(null)}
          label="Đồng Phê duyệt Cấp 2 Break-Glass"
        >
          <div className="modal-card">
            <h3 style={{ marginTop: 0 }}>Đồng Phê duyệt Cấp 2 (Dual-Approval): {l2Target.sessionNo}</h3>
            <p style={{ fontSize: 12.5, color: '#475569', marginTop: 0 }}>
              <strong>L1 đã duyệt bởi:</strong> <span className="mono">{l2Target.firstApprover}</span> ·{' '}
              <strong>Nhân sự nhận quyền:</strong> <span className="mono">{l2Target.userKey}</span> ({l2Target.roleCode}, {l2Target.durationMinutes}p)
            </p>
            <form onSubmit={submitL2} className="form-grid">
              <div className="form-field full">
                <label>Người Đồng phê duyệt Cấp 2 (Khác L1 và Người nhận quyền) *</label>
                <select
                  className="select"
                  required
                  value={coApprover}
                  onChange={(e) => setCoApprover(e.target.value)}
                >
                  <option value="">-- Chọn người đồng phê duyệt Cấp 2 --</option>
                  {users
                    .filter((u) => u.userKey !== l2Target.firstApprover && u.userKey !== l2Target.userKey)
                    .map((u) => (
                      <option key={u.userKey} value={u.userKey}>
                        {userOptionLabel(u)}
                      </option>
                    ))}
                </select>
              </div>
              <div className="form-field full">
                <label>Ghi chú kích hoạt khẩn cấp</label>
                <input
                  className="input"
                  value={l2Comment}
                  onChange={(e) => setL2Comment(e.target.value)}
                  placeholder="Xác nhận kiểm tra ticket ITSM và bật đồng hồ tự thu hồi"
                />
              </div>
              <div className="form-field full" style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn" onClick={() => setL2Target(null)}>Hủy</button>
                <button type="submit" className="btn btn-primary">Xác nhận Dual-Approve &amp; Kích hoạt</button>
              </div>
            </form>
          </div>
        </ModalBackdrop>
      )}

      {postTarget && (
        <ModalBackdrop
          className="modal-backdrop"
          onClose={() => setPostTarget(null)}
          label="Hậu kiểm Bắt buộc Break-Glass"
        >
          <div className="modal-card">
            <h3 style={{ marginTop: 0 }}>Hậu kiểm Bắt buộc Sau Break-Glass: {postTarget.sessionNo}</h3>
            <p style={{ fontSize: 12.5, color: '#475569', marginTop: 0 }}>
              Đối chiếu thao tác thực tế trong cửa sổ khẩn cấp của <span className="mono">{postTarget.userKey}</span> với Ticket <strong>{postTarget.incidentTicketNo}</strong>.
            </p>
            <form onSubmit={submitPostReview} className="form-grid">
              <div className="form-field full">
                <label>Kết luận Hậu kiểm *</label>
                <select
                  className="select"
                  value={postForm.postReviewStatus}
                  onChange={(e) => setPostForm({ ...postForm, postReviewStatus: e.target.value })}
                >
                  <option value="PASSED">PASSED — Hợp lệ, khớp biên bản sự cố</option>
                  <option value="VIOLATION">VIOLATION — Phát hiện thao tác vượt phạm vi / sai quy trình</option>
                </select>
              </div>
              <div className="form-field full">
                <label>Biên bản Hậu kiểm Chi tiết (tối thiểu 10 ký tự) *</label>
                <textarea
                  className="textarea"
                  rows={3}
                  required
                  minLength={10}
                  value={postForm.postReviewNotes}
                  onChange={(e) => setPostForm({ ...postForm, postReviewNotes: e.target.value })}
                  placeholder="Ghi nhận kết quả đối chiếu Audit Log SHA-256 và chứng từ sự cố..."
                />
              </div>
              <div className="form-field full" style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn" onClick={() => setPostTarget(null)}>Hủy</button>
                <button type="submit" className="btn btn-primary">Hoàn tất Hậu kiểm</button>
              </div>
            </form>
          </div>
        </ModalBackdrop>
      )}
    </div>
  );
}
