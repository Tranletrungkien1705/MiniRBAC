import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch, exportTablePdf, exportTableXlsx } from '../api';
import { ModalBackdrop } from '../components/BackdropOverlay';
import { DataToolbar } from '../components/DataToolbar';
import { useVinaPageExport } from '../vinacore-ui';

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
  }, [q, statusFilter, page, pageSize]);

  useVinaPageExport({
    title: 'Yêu cầu Truy cập & Cấp quyền JIT',
    onExportExcel: () => exportTableXlsx(
      'Danh sách Yêu cầu Truy cập & Cấp quyền Tạm thời (JIT)',
      'YeuCauJIT',
      ['Mã phiếu', 'Người nhận quyền', 'Vai trò', 'Phạm vi', 'Thời hạn JIT', 'Cảnh báo SoD', 'Trạng thái', 'Hết hạn UTC', 'Lý do'],
      (data.items || []).map((rq) => [
        rq.requestNo, rq.targetUserKey, rq.roleCode, rq.scopeUnitCode || 'ALL',
        rq.durationHours ? `${rq.durationHours} giờ` : 'Vĩnh viễn',
        rq.sodConflictSummary ? `${rq.sodSeverity}: ${rq.sodConflictSummary}` : 'Sạch SoD',
        rq.status, rq.expiresAtUtc ? new Date(rq.expiresAtUtc).toLocaleString('vi-VN') : '—', rq.businessReason || ''
      ]),
      'yeu-cau-truy-cap-jit',
      `Tổng ${data.total || 0} phiếu yêu cầu`
    ),
    onExportPdf: () => exportTablePdf(
      'DANH SÁCH YÊU CẦU TRUY CẬP & CẤP QUYỀN TẠM THỜI (JIT)',
      `Trang ${data.page}/${data.totalPages} · Tổng ${data.total} phiếu`,
      ['Mã phiếu', 'Người nhận quyền', 'Vai trò / Scope', 'Thời hạn', 'Cảnh báo SoD', 'Trạng thái', 'Lý do'],
      (data.items || []).map((rq) => [
        rq.requestNo, rq.targetUserKey, `${rq.roleCode} (${rq.scopeUnitCode || 'ALL'})`,
        rq.durationHours ? `${rq.durationHours}h` : 'Vĩnh viễn',
        rq.sodConflictSummary ? `${rq.sodSeverity}: ${rq.sodConflictSummary}` : 'Sạch SoD',
        rq.status, rq.businessReason || ''
      ]),
      true,
      'yeu-cau-truy-cap-jit'
    )
  }, [data]);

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
      comment = window.prompt('Nhập lý do từ chối:') || 'Không đạt điều kiện nghiệp vụ';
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
          <h2 className="card-title">Yêu cầu Truy cập & Cấp quyền Tạm thời (JIT Workflow)</h2>
          <div style={{ fontSize: 12, color: '#475569', marginTop: 2 }}>
            Luồng trạng thái: Requested → ManagerApproved → SecurityApproved → Provisioned (có hạn JIT) → AutoRevoked / Rejected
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
            <option value="Requested">Requested</option>
            <option value="ManagerApproved">ManagerApproved</option>
            <option value="SecurityApproved">SecurityApproved</option>
            <option value="Provisioned">Provisioned</option>
            <option value="AutoRevoked">AutoRevoked</option>
            <option value="Rejected">Rejected</option>
          </select>
        )}
      />

      <div className="table-wrap" data-no-row-detail="true">
        <table>
          <thead>
            <tr>
              <th>Mã phiếu</th>
              <th>Người nhận quyền</th>
              <th>Vai trò / Phạm vi</th>
              <th>Thời hạn JIT</th>
              <th>Cảnh báo SoD</th>
              <th>Trạng thái</th>
              <th>Hết hạn UTC</th>
              <th>Hành động Workflow</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((rq) => (
              <tr
                key={rq.id}
                style={{ cursor: 'pointer' }}
                onClick={() => navigate(`/access-requests/${rq.id}`)}
              >
                <td className="mono" style={{ fontWeight: 700, color: '#00703c' }}>{rq.requestNo}</td>
                <td>
                  <div>{rq.targetUserKey}</div>
                  <div style={{ fontSize: 11, color: '#64748b' }}>Lý do: {rq.businessReason}</div>
                </td>
                <td>
                  <span className="badge badge-blue">{rq.roleCode}</span>{' '}
                  <span className="mono" style={{ fontSize: 11 }}>{rq.scopeUnitCode || 'ALL'}</span>
                </td>
                <td>{rq.durationHours ? `${rq.durationHours} giờ` : 'Vĩnh viễn'}</td>
                <td>
                  {rq.sodConflictSummary
                    ? <span className={`badge ${rq.sodSeverity === 'CRITICAL' ? 'badge-red' : 'badge-amber'}`}>{rq.sodSeverity}: {rq.sodConflictSummary}</span>
                    : <span className="badge badge-green">Sạch SoD</span>}
                </td>
                <td>
                  <span className={`badge ${STATUS_BADGE[rq.status] || 'badge-slate'}`}>{rq.status}</span>
                </td>
                <td className="mono" style={{ fontSize: 11 }}>
                  {rq.expiresAtUtc ? new Date(rq.expiresAtUtc).toLocaleString('vi-VN') : '—'}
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
                        <button type="button" className="btn btn-sm btn-primary" onClick={() => runAction(rq.id, 'PROVISION')}>Cấp phát JIT</button>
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
              <tr><td colSpan={8} style={{ textAlign: 'center', color: '#64748b' }}>Không có phiếu yêu cầu nào.</td></tr>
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
                <label>Người nhận quyền (UserKey)</label>
                <input
                  className="input"
                  list="jit-users-dl"
                  required
                  value={form.targetUserKey}
                  onChange={(e) => setForm({ ...form, targetUserKey: e.target.value })}
                  placeholder="vd: khanh.bui@vinacore.vn"
                />
                <datalist id="jit-users-dl">
                  {users.map((u) => <option key={u.userKey} value={u.userKey}>{u.fullName}</option>)}
                </datalist>
              </div>
              <div className="form-field">
                <label>Vai trò yêu cầu</label>
                <select className="select" required value={form.roleCode} onChange={(e) => setForm({ ...form, roleCode: e.target.value })}>
                  <option value="">-- Chọn vai trò --</option>
                  {roles.map((r) => <option key={r.code} value={r.code}>{r.code} — {r.name}</option>)}
                </select>
              </div>
              <div className="form-field">
                <label>Phạm vi đơn vị (Scope)</label>
                <select className="select" value={form.scopeUnitCode} onChange={(e) => setForm({ ...form, scopeUnitCode: e.target.value })}>
                  <option value="">Toàn tập đoàn (ALL)</option>
                  {scopes.map((s) => <option key={s.unitCode} value={s.unitCode}>{s.unitCode} — {s.unitName}</option>)}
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
