import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch, downloadBinary, exportTablePdf, exportTableXlsx } from '../api';
import { ModalBackdrop } from '../components/BackdropOverlay';
import { useVinaPageExport } from '../vinacore-ui';

export function RecertificationPage({ onNotify }) {
  const navigate = useNavigate();
  const [campaigns, setCampaigns] = useState([]);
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
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  useEffect(() => { loadList(); }, []);

  useVinaPageExport({
    title: 'Rà soát Phân quyền Định kỳ',
    onExportExcel: () => exportTableXlsx(
      'Danh sách Chiến dịch Rà soát Phân quyền Định kỳ',
      'ChienDichRaSoat',
      ['Mã chiến dịch', 'Tên chiến dịch', 'Quý', 'Tiến độ (%)', 'CERTIFY', 'REVOKE', 'ESCALATE', 'Trạng thái'],
      campaigns.map((c) => [
        c.code, c.name, c.quarter, `${c.completionPct}% (${c.decidedItems}/${c.totalItems})`,
        String(c.certifiedCount), String(c.revokedCount), String(c.escalatedCount || 0), c.status
      ]),
      'ra-soat-dinh-ky-theo-quy'
    ),
    onExportPdf: () => exportTablePdf(
      'CHIẾN DỊCH RÀ SOÁT PHÂN QUYỀN ĐỊNH KỲ THEO QUÝ',
      `Tổng ${campaigns.length} chiến dịch kiểm toán định kỳ`,
      ['Mã chiến dịch', 'Tên chiến dịch', 'Quý', 'Tiến độ', 'CERTIFY', 'REVOKE', 'Trạng thái'],
      campaigns.map((c) => [
        c.code, c.name, c.quarter, `${c.completionPct}%`, String(c.certifiedCount), String(c.revokedCount), c.status
      ]),
      false,
      'ra-soat-dinh-ky-theo-quy'
    )
  }, [campaigns]);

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
      if (created?.campaign?.id) navigate(`/recertification/${created.campaign.id}`);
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

        <div className="table-wrap" data-no-row-detail="true">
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
                <tr key={c.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/recertification/${c.id}`)}>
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
                  <td onClick={(e) => e.stopPropagation()}>
                    <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                      <button type="button" className="btn btn-sm btn-primary" onClick={() => navigate(`/recertification/${c.id}`)}>Mở chi tiết</button>
                      <button type="button" className="btn btn-sm btn-outline-teal" onClick={() => downloadCampaignPdf(c)}>PDF Kiểm toán</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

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
