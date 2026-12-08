import React, { useEffect, useState } from 'react';
import { apiFetch, downloadBinary } from '../api';

export function RecertificationPage({ onNotify }) {
  const [campaigns, setCampaigns] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    code: '',
    name: 'Chiến dịch Rà soát Quyền Quý 1/2027',
    quarter: 'Q1-2027',
    scopeFilter: 'Toàn bộ quyền hiệu lực',
    dueDays: 14
  });

  const loadList = async () => {
    try {
      const res = await apiFetch('/api/v1/reviews/campaigns');
      const list = res.items || [];
      setCampaigns(list);
      if (list.length > 0 && !selectedId) setSelectedId(list[0].id);
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  const loadDetail = async (id) => {
    if (!id) return;
    try {
      const res = await apiFetch(`/api/v1/reviews/campaigns/${id}`);
      setDetail(res);
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  useEffect(() => { loadList(); }, []);
  useEffect(() => { if (selectedId) loadDetail(selectedId); }, [selectedId]);

  const createCampaign = async (e) => {
    e.preventDefault();
    try {
      const created = await apiFetch('/api/v1/reviews/campaigns', {
        method: 'POST',
        body: JSON.stringify({ ...form, dueDays: Number(form.dueDays) || 14 })
      });
      onNotify?.('Đã khởi tạo chiến dịch rà soát định kỳ mới');
      setShowCreate(false);
      await loadList();
      if (created?.campaign?.id) setSelectedId(created.campaign.id);
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  const decideItem = async (itemId, decision) => {
    const comment = decision === 'REVOKE'
      ? (window.prompt('Ghi chú lý do thu hồi quyền:') || 'Không còn nhu cầu sử dụng')
      : 'Đã xác nhận đúng nhiệm vụ hiện tại';
    try {
      await apiFetch(`/api/v1/reviews/campaigns/${selectedId}/decide`, {
        method: 'POST',
        body: JSON.stringify({ itemId, decision, comment })
      });
      onNotify?.(`Đã ghi nhận quyết định ${decision}`);
      await loadDetail(selectedId);
      await loadList();
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  const completeCampaign = async () => {
    if (!window.confirm('Đóng chiến dịch rà soát? Mọi quyền HIGH/CRITICAL chưa xác nhận sẽ bị tự động thu hồi!')) return;
    try {
      await apiFetch(`/api/v1/reviews/campaigns/${selectedId}/complete`, { method: 'POST' });
      onNotify?.('Đã đóng chiến dịch rà soát định kỳ');
      await loadDetail(selectedId);
      await loadList();
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  return (
    <div>
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Chiến dịch Rà soát Phân quyền Định kỳ Theo Quý (Access Recertification)</h2>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-outline-teal btn-sm" onClick={() => downloadBinary('/api/v1/export/rbac.xlsx', 'minirbac-phan-quyen.xlsx')}>Xuất Excel</button>
            <button type="button" className="btn btn-outline-teal btn-sm" onClick={() => downloadBinary('/api/v1/export/rbac-matrix.pdf', 'minirbac-audit-matrix.pdf')}>In / Tải PDF</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowCreate(true)}>+ Tạo Chiến dịch Quý</button>
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Mã chiến dịch</th>
                <th>Tên chiến dịch</th>
                <th>Quý</th>
                <th>Tiến độ hoàn tất</th>
                <th>Xác nhận / Thu hồi</th>
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {campaigns.map((c) => (
                <tr key={c.id} style={c.id === selectedId ? { background: '#f0fdfa' } : undefined}>
                  <td className="mono" style={{ fontWeight: 700 }}>{c.code}</td>
                  <td>{c.name}</td>
                  <td><span className="badge badge-blue">{c.quarter}</span></td>
                  <td>
                    <div style={{ fontWeight: 700 }}>{c.completionPct}% ({c.decidedItems}/{c.totalItems})</div>
                  </td>
                  <td>
                    <span className="badge badge-green">CERTIFY: {c.certifiedCount}</span>{' '}
                    <span className="badge badge-red">REVOKE: {c.revokedCount}</span>
                  </td>
                  <td><span className={`badge ${c.status === 'IN_PROGRESS' ? 'badge-amber' : 'badge-teal'}`}>{c.status}</span></td>
                  <td>
                    <button type="button" className="btn btn-sm" onClick={() => setSelectedId(c.id)}>Xem chi tiết</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {detail && (
        <div className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">{detail.campaign.name} ({detail.completionPct}% hoàn tất)</h2>
              <div style={{ fontSize: 12, color: '#475569' }}>
                Trạng thái: {detail.campaign.status} · Hạn chót: {new Date(detail.campaign.dueDateUtc).toLocaleDateString('vi-VN')}
              </div>
            </div>
            {detail.campaign.status === 'IN_PROGRESS' && (
              <button type="button" className="btn btn-primary btn-sm" onClick={completeCampaign}>
                Đóng Chiến dịch & Thu hồi Mục Quá hạn
              </button>
            )}
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Nhân sự</th>
                  <th>Vai trò</th>
                  <th>Mức rủi ro</th>
                  <th>Cảnh báo SoD</th>
                  <th>Quyết định</th>
                  <th>Người duyệt / Ghi chú</th>
                  <th>Thao tác Rà soát</th>
                </tr>
              </thead>
              <tbody>
                {(detail.items || []).map((it) => (
                  <tr key={it.id}>
                    <td className="mono">{it.userKey}</td>
                    <td><span className="badge badge-blue">{it.roleCode}</span></td>
                    <td>
                      <span className={`badge ${it.riskLevel === 'CRITICAL' ? 'badge-red' : it.riskLevel === 'HIGH' ? 'badge-amber' : 'badge-slate'}`}>
                        {it.riskLevel}
                      </span>
                    </td>
                    <td>{it.hasSodConflict ? <span className="badge badge-red">Có SoD</span> : <span className="badge badge-green">Sạch</span>}</td>
                    <td>
                      <span className={`badge ${it.decision === 'CERTIFY' ? 'badge-green' : it.decision === 'REVOKE' ? 'badge-red' : 'badge-amber'}`}>
                        {it.decision}
                      </span>
                    </td>
                    <td style={{ fontSize: 12 }}>
                      {it.decidedBy ? `${it.decidedBy}: ${it.reviewerComment || ''}` : 'Chờ thẩm định'}
                    </td>
                    <td>
                      {detail.campaign.status === 'IN_PROGRESS' && (
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button type="button" className="btn btn-sm btn-primary" onClick={() => decideItem(it.id, 'CERTIFY')}>Giữ quyền</button>
                          <button type="button" className="btn btn-sm btn-danger" onClick={() => decideItem(it.id, 'REVOKE')}>Thu hồi</button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showCreate && (
        <div className="modal-backdrop">
          <div className="modal-card">
            <h3 style={{ marginTop: 0 }}>Khởi tạo Chiến dịch Rà soát Quyền Theo Quý</h3>
            <form onSubmit={createCampaign} className="form-grid">
              <div className="form-field">
                <label>Mã chiến dịch (để trống tự sinh)</label>
                <input className="input" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="REC-Q1-2027" />
              </div>
              <div className="form-field">
                <label>Quý kiểm toán</label>
                <input className="input" required value={form.quarter} onChange={(e) => setForm({ ...form, quarter: e.target.value })} />
              </div>
              <div className="form-field full">
                <label>Tên chiến dịch</label>
                <input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="form-field">
                <label>Phạm vi rà soát</label>
                <input className="input" value={form.scopeFilter} onChange={(e) => setForm({ ...form, scopeFilter: e.target.value })} />
              </div>
              <div className="form-field">
                <label>Số ngày thực hiện</label>
                <input type="number" min={1} max={90} className="input" value={form.dueDays} onChange={(e) => setForm({ ...form, dueDays: e.target.value })} />
              </div>
              <div className="form-field full" style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn" onClick={() => setShowCreate(false)}>Hủy</button>
                <button type="submit" className="btn btn-primary">Khởi tạo & Chụp danh sách</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
