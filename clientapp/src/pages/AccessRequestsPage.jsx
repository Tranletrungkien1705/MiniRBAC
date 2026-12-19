import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch, exportTablePdf, exportTableXlsx } from '../api';
import { ModalBackdrop } from '../components/BackdropOverlay';
import { DataToolbar } from '../components/DataToolbar';
import { useVinaPageExport } from '../vinacore-ui';
import {
  subscribeRbacRealtime,
  translateJitStatus,
  translateSeverity,
  translateSodSummaryEntry,
  userOptionLabel
} from '../utils/rbacLabels';

const STATUS_BADGE = {
  Requested: 'badge-blue',
  ManagerApproved: 'badge-amber',
  SecurityApproved: 'badge-teal',
  Provisioned: 'badge-green',
  AutoRevoked: 'badge-slate',
  Rejected: 'badge-red'
};

export function AccessRequestsPage({ onNotify }) {
  const navigate = useNavigate();
  const [data, setData] = useState({ items: [], total: 0, page: 1, pageSize: 15, totalPages: 1 });
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [roles, setRoles] = useState([]);
  const [scopes, setScopes] = useState([]);
  const [users, setUsers] = useState([]);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    targetUserKey: '',
    roleCode: '',
    scopeUnitCode: '',
    durationHours: 24,
    businessReason: ''
  });

  const load = async () => {
    try {
      const qs = new URLSearchParams({
        q,
        status: statusFilter,
        page: String(page),
        pageSize: String(pageSize)
      });
      const res = await apiFetch(`/api/v1/access-requests?${qs}`);
      setData(res);
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  useEffect(() => {
    load();
    return subscribeRbacRealtime((evt) => {
      if (!evt?.type || evt.type.startsWith('access_request') || evt.type === 'broadcast') {
        load();
      }
    });
  }, [q, statusFilter, page, pageSize]);

  const roleNameMap = useMemo(() => {
    const m = {};
    for (const r of roles) m[r.code] = r.name || r.code;
    return m;
  }, [roles]);

  const rolesMap = useMemo(() => {
    const m = {};
    for (const r of roles) {
      if (r?.code) {
        m[r.code] = r;
        m[String(r.code).toUpperCase()] = r;
      }
    }
    return m;
  }, [roles]);

  const scopeNameMap = useMemo(() => {
    const m = {};
    for (const s of scopes) m[s.unitCode] = s.unitName || s.unitCode;
    return m;
  }, [scopes]);

  const userNameMap = useMemo(() => {
    const m = {};
    for (const u of users) m[u.userKey] = u.fullName || u.userKey;
    return m;
  }, [users]);

  useVinaPageExport({
    title: 'Yêu cầu Truy cập & Cấp quyền JIT',
    onExportExcel: () => exportTableXlsx(
      'Danh sách Yêu cầu Truy cập & Cấp quyền Tạm thời (JIT)',
      'YeuCauJIT',
      ['Mã phiếu', 'Người nhận quyền', 'Vai trò', 'Đơn vị', 'Thời hạn', 'Cảnh báo SoD', 'Trạng thái', 'Hết hạn', 'Lý do'],
      (data.items || []).map((rq) => [
        rq.requestNo, userNameMap[rq.targetUserKey] || rq.targetUserKey, roleNameMap[rq.roleCode] || rq.roleCode,
        rq.scopeUnitCode ? (scopeNameMap[rq.scopeUnitCode] || rq.scopeUnitCode) : 'Toàn hệ thống',
        rq.durationHours ? `${rq.durationHours} giờ` : 'Vĩnh viễn',
        rq.sodConflictSummary ? `${translateSeverity(rq.sodSeverity)}: ${translateSodSummaryEntry(rq.sodConflictSummary, { rolesMap })}` : 'Sạch xung đột',
        translateJitStatus(rq.status), rq.expiresAtUtc ? new Date(rq.expiresAtUtc).toLocaleString('vi-VN') : '—', rq.businessReason || ''
      ]),
      'yeu-cau-truy-cap-jit',
      `Tổng ${data.total || 0} phiếu yêu cầu`
    ),
    onExportPdf: () => exportTablePdf(
      'DANH SÁCH YÊU CẦU TRUY CẬP & CẤP QUYỀN TẠM THỜI (JIT)',
      `Trang ${data.page}/${data.totalPages} · Tổng ${data.total} phiếu`,
      ['Mã phiếu', 'Người nhận quyền', 'Vai trò / Đơn vị', 'Thời hạn', 'Cảnh báo SoD', 'Trạng thái', 'Lý do'],
      (data.items || []).map((rq) => [
        rq.requestNo, userNameMap[rq.targetUserKey] || rq.targetUserKey,
        `${roleNameMap[rq.roleCode] || rq.roleCode} (${rq.scopeUnitCode ? (scopeNameMap[rq.scopeUnitCode] || rq.scopeUnitCode) : 'Toàn hệ thống'})`,
        rq.durationHours ? `${rq.durationHours}h` : 'Vĩnh viễn',
        rq.sodConflictSummary ? `${translateSeverity(rq.sodSeverity)}: ${translateSodSummaryEntry(rq.sodConflictSummary, { rolesMap })}` : 'Sạch xung đột',
        translateJitStatus(rq.status), rq.businessReason || ''
      ]),
      true,
      'yeu-cau-truy-cap-jit'
    )
  }, [data, roleNameMap, rolesMap, scopeNameMap, userNameMap]);

  useEffect(() => {
    Promise.all([
      apiFetch('/api/roles'),
      apiFetch('/api/v1/scopes?page=1&pageSize=50'),
      apiFetch('/api/v1/users-directory?page=1&pageSize=50')
    ]).then(([r, s, u]) => {
      setRoles(r.items || []);
      setScopes(s.items || []);
      setUsers(u.items || []);
    }).catch(() => {});
  }, []);

  const submitNew = async (e) => {
    e.preventDefault();
    try {
      const res = await apiFetch('/api/v1/access-requests', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          durationHours: Number(form.durationHours) || 24
        })
      });
      const sodCount = res.sodConflicts?.length || 0;
      onNotify?.(
        sodCount > 0
          ? `Đã tạo phiếu ${res.request.RequestNo || res.request.requestNo} (Cảnh báo ${sodCount} xung đột SoD!)`
          : `Đã tạo phiếu ${res.request.RequestNo || res.request.requestNo}`
      );
      setShowCreate(false);
      setForm({ targetUserKey: '', roleCode: '', scopeUnitCode: '', durationHours: 24, businessReason: '' });
      await load();
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  const runAction = async (id, action) => {
    let comment = '';
    if (action === 'REJECT') {
      const input = window.prompt('Nhập lý do từ chối:');
      if (input === null) return;
      comment = input.trim() || 'Không đạt điều kiện nghiệp vụ';
    }
    try {
      await apiFetch(`/api/v1/access-requests/${id}/action`, {
        method: 'POST',
        body: JSON.stringify({ action, comment })
      });
      onNotify?.(`Đã thực hiện bước ${action}`);
      await load();
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Yêu cầu truy cập &amp; cấp quyền tạm thời</h2>
          <div style={{ fontSize: 12, color: '#475569', marginTop: 2 }}>
            Quy trình duyệt 3 bước: Khởi tạo → Quản lý duyệt → Bảo mật thẩm định → Cấp quyền tạm thời → Tự động thu hồi khi hết hạn
          </div>
        </div>
      </div>

      <DataToolbar
        searchValue={q}
        onSearchChange={(val) => { setQ(val); setPage(1); }}
        searchPlaceholder="Tìm mã phiếu, nhân sự, vai trò..."
        page={data.page}
        totalPages={data.totalPages}
        total={data.total}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={(sz) => { setPageSize(sz); setPage(1); }}
        onCreate={() => setShowCreate(true)}
        createLabel="+ Tạo phiếu JIT"
        onNotify={onNotify}
        extraFilters={(
          <select
            className="select"
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
          >
            <option value="">Tất cả trạng thái</option>
            <option value="Requested">Chờ Quản lý duyệt</option>
            <option value="ManagerApproved">Quản lý đã duyệt · Chờ Bảo mật</option>
            <option value="SecurityApproved">Bảo mật đã duyệt · Chờ cấp phát</option>
            <option value="Provisioned">Đang hiệu lực</option>
            <option value="AutoRevoked">Đã tự thu hồi / Hết hạn</option>
            <option value="Rejected">Đã từ chối</option>
          </select>
        )}
      />

      <div className="table-wrap" data-no-row-detail="true">
        <table>
          <thead>
            <tr>
              <th>Phiếu &amp; Thời hạn</th>
              <th>Người được cấp quyền</th>
              <th>Vai trò &amp; Phạm vi</th>
              <th>Xung đột &amp; Trạng thái</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((rq) => (
              <tr
                key={rq.id}
                style={{ cursor: 'pointer' }}
                onClick={() => navigate(`/access-requests/${rq.id}`)}
              >
                <td>
                  <div className="tnum" style={{ fontWeight: 700, color: '#00703c' }}>{rq.requestNo}</div>
                  <div className="cell-sub tnum">
                    {rq.durationHours ? `Hiệu lực: ${rq.durationHours} giờ` : 'Vĩnh viễn'}
                  </div>
                  {rq.expiresAtUtc ? (
                    <div className="cell-sub tnum">Hết hạn: {new Date(rq.expiresAtUtc).toLocaleString('vi-VN')}</div>
                  ) : null}
                </td>
                <td>
                  <div style={{ fontWeight: 700 }}>{userNameMap[rq.targetUserKey] || rq.targetUserKey}</div>
                  <div className="cell-sub">{rq.targetUserKey}</div>
                  <div className="cell-sub">Lý do: {rq.businessReason}</div>
                </td>
                <td>
                  <span className="badge badge-blue">{roleNameMap[rq.roleCode] || rq.roleCode}</span>
                  <div className="cell-sub">
                    {rq.scopeUnitCode ? (scopeNameMap[rq.scopeUnitCode] || rq.scopeUnitCode) : 'Toàn hệ thống'}
                  </div>
                </td>
                <td>
                  <div style={{ marginBottom: 4 }}>
                    <span className={`badge ${STATUS_BADGE[rq.status] || 'badge-slate'}`}>{translateJitStatus(rq.status)}</span>
                  </div>
                  {rq.sodConflictSummary
                    ? <span className={`badge ${rq.sodSeverity === 'CRITICAL' ? 'badge-red' : 'badge-amber'}`}>{translateSeverity(rq.sodSeverity)}: {translateSodSummaryEntry(rq.sodConflictSummary, { rolesMap })}</span>
                    : <span className="badge badge-green">Không có xung đột</span>}
                </td>
                <td onClick={(e) => e.stopPropagation()}>
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-teal"
                      onClick={() => navigate(`/access-requests/${rq.id}`)}
                    >
                      Chi tiết
                    </button>
                    {rq.status === 'Requested' && (
                      <>
                        <button type="button" className="btn btn-sm btn-primary" onClick={() => runAction(rq.id, 'MANAGER_APPROVE')}>Duyệt Quản lý</button>
                        <button type="button" className="btn btn-sm btn-danger" onClick={() => runAction(rq.id, 'REJECT')}>Từ chối</button>
                      </>
                    )}
                    {rq.status === 'ManagerApproved' && (
                      <>
                        <button type="button" className="btn btn-sm btn-primary" onClick={() => runAction(rq.id, 'SECURITY_APPROVE')}>Duyệt Bảo mật</button>
                        <button type="button" className="btn btn-sm btn-danger" onClick={() => runAction(rq.id, 'REJECT')}>Từ chối</button>
                      </>
                    )}
                    {rq.status === 'SecurityApproved' && (
                      <>
                        <button type="button" className="btn btn-sm btn-primary" onClick={() => runAction(rq.id, 'PROVISION')}>Cấp quyền</button>
                        <button type="button" className="btn btn-sm btn-danger" onClick={() => runAction(rq.id, 'REJECT')}>Từ chối</button>
                      </>
                    )}
                    {rq.status === 'Provisioned' && (
                      <button type="button" className="btn btn-sm btn-danger" onClick={() => runAction(rq.id, 'REVOKE')}>Thu hồi ngay</button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {data.items.length === 0 && (
              <tr><td colSpan={5} style={{ textAlign: 'center', color: '#64748b' }}>Không có phiếu yêu cầu nào.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {showCreate && (
        <ModalBackdrop
          className="modal-backdrop"
          onClose={() => setShowCreate(false)}
          label="Tạo Phiếu Yêu cầu Truy cập JIT"
        >
          <div className="modal-card">
            <h3 style={{ marginTop: 0 }}>Tạo Phiếu Yêu cầu Truy cập JIT</h3>
            <form onSubmit={submitNew} className="form-grid">
              <div className="form-field">
                <label>Nhân sự nhận quyền *</label>
                <select
                  className="select"
                  required
                  value={form.targetUserKey}
                  onChange={(e) => setForm({ ...form, targetUserKey: e.target.value })}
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
                <label>Vai trò yêu cầu *</label>
                <select className="select" required value={form.roleCode} onChange={(e) => setForm({ ...form, roleCode: e.target.value })}>
                  <option value="">-- Chọn vai trò --</option>
                  {roles.map((r) => <option key={r.code} value={r.code}>{r.name || r.code}</option>)}
                </select>
              </div>
              <div className="form-field">
                <label>Phạm vi đơn vị</label>
                <select className="select" value={form.scopeUnitCode} onChange={(e) => setForm({ ...form, scopeUnitCode: e.target.value })}>
                  <option value="">Toàn tập đoàn</option>
                  {scopes.map((s) => <option key={s.unitCode} value={s.unitCode}>{s.unitName || s.unitCode}</option>)}
                </select>
              </div>
              <div className="form-field">
                <label>Thời hạn JIT (Giờ)</label>
                <input
                  type="number"
                  min={1}
                  max={720}
                  className="input"
                  value={form.durationHours}
                  onChange={(e) => setForm({ ...form, durationHours: e.target.value })}
                />
              </div>
              <div className="form-field full">
                <label>Lý do nghiệp vụ</label>
                <textarea
                  className="textarea"
                  rows={3}
                  required
                  value={form.businessReason}
                  onChange={(e) => setForm({ ...form, businessReason: e.target.value })}
                  placeholder="Nêu rõ ticket/công việc cần quyền tạm thời..."
                />
              </div>
              <div className="form-field full" style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn" onClick={() => setShowCreate(false)}>Hủy</button>
                <button type="submit" className="btn btn-primary">Gửi yêu cầu</button>
              </div>
            </form>
          </div>
        </ModalBackdrop>
      )}
    </div>
  );
}
