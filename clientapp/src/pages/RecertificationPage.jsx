import React, { useEffect, useState } from 'react';
import { apiFetch, downloadBinary, exportTablePdf, exportTableXlsx } from '../api';
import { ModalBackdrop } from '../components/BackdropOverlay';
import { useVinaPageExport } from '../vinacore-ui';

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

  useVinaPageExport({
    title: detail?.campaign?.code ? `Rà soát Quyền (${detail.campaign.code})` : 'Rà soát Phân quyền Định kỳ',
    onExportExcel: () => {
      if (detail?.items?.length) {
        return exportTableXlsx(
          `Chi tiết Rà soát Quyền — ${detail.campaign.name}`,
          'RaSoatDinhKy',
          ['Nhân sự', 'Vai trò', 'Mức rủi ro', 'Cảnh báo SoD', 'Quyết định', 'Người duyệt / Chuyển cấp', 'Ghi chú'],
          detail.items.map((it) => [
            it.userKey, it.roleCode, it.riskLevel, it.hasSodConflict ? 'Có SoD' : 'Sạch',
            it.decision, it.escalateToUserKey || it.decidedBy || 'Chờ thẩm định', it.reviewerComment || ''
          ]),
          `ra-soat-dinh-ky-${detail.campaign.code}`,
          `Trạng thái: ${detail.campaign.status} · Tiến độ: ${detail.completionPct}%`
        );
      }
      return exportTableXlsx(
        'Danh sách Chiến dịch Rà soát Phân quyền Định kỳ',
        'ChienDichRaSoat',
        ['Mã chiến dịch', 'Tên chiến dịch', 'Quý', 'Tiến độ (%)', 'CERTIFY', 'REVOKE', 'ESCALATE', 'Trạng thái'],
        campaigns.map((c) => [
          c.code, c.name, c.quarter, `${c.completionPct}% (${c.decidedItems}/${c.totalItems})`,
          String(c.certifiedCount), String(c.revokedCount), String(c.escalatedCount || 0), c.status
        ]),
        'ra-soat-dinh-ky-theo-quy'
      );
    },
    onExportPdf: () => {
      if (detail?.items?.length) {
        return exportTablePdf(
          `CHI TIẾT RÀ SOÁT PHÂN QUYỀN ĐỊNH KỲ — ${detail.campaign.code}`,
          `${detail.campaign.name} · Tiến độ: ${detail.completionPct}% · Trạng thái: ${detail.campaign.status}`,
          ['Nhân sự', 'Vai trò', 'Rủi ro', 'SoD', 'Quyết định', 'Người duyệt / Chuyển cấp'],
          detail.items.map((it) => [
            it.userKey, it.roleCode, it.riskLevel, it.hasSodConflict ? 'Có SoD' : 'Sạch',
            it.decision, it.escalateToUserKey || it.decidedBy || 'Chờ thẩm định'
          ]),
          true,
          `ra-soat-dinh-ky-${detail.campaign.code}`
        );
      }
      return exportTablePdf(
        'CHIẾN DỊCH RÀ SOÁT PHÂN QUYỀN ĐỊNH KỲ THEO QUÝ',
        `Tổng ${campaigns.length} chiến dịch kiểm toán định kỳ`,
        ['Mã chiến dịch', 'Tên chiến dịch', 'Quý', 'Tiến độ', 'CERTIFY', 'REVOKE', 'Trạng thái'],
        campaigns.map((c) => [
          c.code, c.name, c.quarter, `${c.completionPct}%`, String(c.certifiedCount), String(c.revokedCount), c.status
        ]),
        false,
        'ra-soat-dinh-ky-theo-quy'
      );
    }
  }, [campaigns, detail]);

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
    let comment = 'Đã xác nhận đúng nhiệm vụ hiện tại';
    let escalateToUserKey = null;

    if (decision === 'REVOKE') {
      const input = window.prompt('Ghi chú lý do thu hồi quyền:', 'Không còn nhu cầu sử dụng');
      if (input === null) return;
      comment = input || 'Không còn nhu cầu sử dụng';
    } else if (decision === 'ESCALATE') {
      const target = window.prompt('Chuyển cấp thẩm định tới (Email Quản lý / DPO):', 'admin@minisso.dev');
      if (target === null) return;
      escalateToUserKey = target.trim() || 'admin@minisso.dev';
      comment = `Chuyển cấp thẩm định lên ${escalateToUserKey} do có rủi ro cao/SoD`;
    }

    try {
      await apiFetch(`/api/v1/reviews/campaigns/${selectedId}/decide`, {
        method: 'POST',
        body: JSON.stringify({ itemId, decision, comment, escalateToUserKey })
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

  const downloadCampaignPdf = async (camp) => {
    try {
      await downloadBinary(
        `/api/v1/reviews/campaigns/${camp.id}/evidence.pdf`,
        `minirbac-recertification-${(camp.code || 'campaign').toLowerCase()}.pdf`
      );
      onNotify?.(`Đã xuất PDF Nghiệm thu Chiến dịch ${camp.code}`);
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  return (
    <div>
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Chiến dịch Rà soát Phân quyền Định kỳ (Q1–Q4 Access Recertification)</h2>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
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
                <th>Kết quả Thẩm định</th>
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
                  <td style={{ minWidth: 160 }}>
                    <div style={{ fontWeight: 700, marginBottom: 4 }}>{c.completionPct}% ({c.decidedItems}/{c.totalItems})</div>
                    <div style={{ height: 6, background: '#e2e8f0', borderRadius: 99, overflow: 'hidden' }}>
                      <div style={{ width: `${Math.min(100, c.completionPct || 0)}%`, height: '100%', background: '#0f766e' }} />
                    </div>
                  </td>
                  <td>
                    <span className="badge badge-green">CERTIFY: {c.certifiedCount}</span>{' '}
                    <span className="badge badge-red">REVOKE: {c.revokedCount}</span>{' '}
                    <span className="badge badge-amber">ESCALATE: {c.escalatedCount || 0}</span>
                  </td>
                  <td><span className={`badge ${c.status === 'IN_PROGRESS' ? 'badge-amber' : 'badge-teal'}`}>{c.status}</span></td>
                  <td>
                    <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                      <button type="button" className="btn btn-sm" onClick={() => setSelectedId(c.id)}>Xem chi tiết</button>
                      <button type="button" className="btn btn-sm btn-outline-teal" onClick={() => downloadCampaignPdf(c)}>PDF Kiểm toán</button>
                    </div>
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
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-outline-teal btn-sm" onClick={() => downloadCampaignPdf(detail.campaign)}>
                Xuất PDF Nghiệm thu Chiến dịch
              </button>
              {detail.campaign.status === 'IN_PROGRESS' && (
                <button type="button" className="btn btn-primary btn-sm" onClick={completeCampaign}>
                  Đóng Chiến dịch &amp; Thu hồi Mục Quá hạn
                </button>
              )}
            </div>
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
                  <th>Người duyệt / Chuyển cấp</th>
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
                      <span className={`badge ${
                        it.decision === 'CERTIFY' ? 'badge-green'
                          : it.decision === 'REVOKE' ? 'badge-red'
                            : it.decision === 'ESCALATE' ? 'badge-blue'
                              : 'badge-amber'
                      }`}>
                        {it.decision}
                      </span>
                    </td>
                    <td style={{ fontSize: 12 }}>
                      {it.decision === 'ESCALATE' && it.escalateToUserKey ? (
                        <div><strong>↗ {it.escalateToUserKey}</strong> ({it.decidedBy})</div>
                      ) : it.decidedBy ? (
                        <div>{it.decidedBy}: {it.reviewerComment || ''}</div>
                      ) : (
                        'Chờ thẩm định'
                      )}
                    </td>
                    <td>
                      {detail.campaign.status === 'IN_PROGRESS' && (
                        <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                          <button type="button" className="btn btn-sm btn-primary" onClick={() => decideItem(it.id, 'CERTIFY')}>Giữ quyền</button>
                          <button type="button" className="btn btn-sm btn-danger" onClick={() => decideItem(it.id, 'REVOKE')}>Thu hồi</button>
                          <button type="button" className="btn btn-sm" onClick={() => decideItem(it.id, 'ESCALATE')}>Chuyển cấp</button>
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
        <ModalBackdrop
          className="modal-backdrop"
          onClose={() => setShowCreate(false)}
          label="Khởi tạo Chiến dịch Rà soát Quyền Theo Quý"
        >
          <div className="modal-card">
            <h3 style={{ marginTop: 0 }}>Khởi tạo Chiến dịch Rà soát Quyền Theo Quý</h3>
            <form onSubmit={createCampaign} className="form-grid">
              <div className="form-field">
                <label>Mã chiến dịch (để trống tự sinh)</label>
                <input className="input" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="REC-Q1-2027" />
              </div>
              <div className="form-field">
                <label>Quý kiểm toán (Q1–Q4)</label>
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
                <button type="submit" className="btn btn-primary">Khởi tạo &amp; Chụp danh sách</button>
              </div>
            </form>
          </div>
        </ModalBackdrop>
      )}
    </div>
  );
}
