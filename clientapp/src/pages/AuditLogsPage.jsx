import React, { useEffect, useState } from 'react';
import { apiFetch, exportTablePdf, exportTableXlsx } from '../api';
import { DataToolbar } from '../components/DataToolbar';
import { useVinaPageExport } from '../vinacore-ui';

export function AuditLogsPage({ onNotify }) {
  const [data, setData] = useState({ items: [], actions: [], total: 0, page: 1, pageSize: 15, totalPages: 1 });
  const [q, setQ] = useState('');
  const [action, setAction] = useState('');
  const [result, setResult] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [chainStatus, setChainStatus] = useState(null);

  const load = async () => {
    try {
      const qs = new URLSearchParams({
        q,
        action,
        result,
        page: String(page),
        pageSize: String(pageSize)
      });
      const res = await apiFetch(`/api/v1/audit-logs?${qs}`);
      setData(res);
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  useEffect(() => { load(); }, [q, action, result, page, pageSize]);

  useVinaPageExport({
    title: 'Nhật ký Kiểm toán Bất biến',
    onExportExcel: () => exportTableXlsx(
      'Nhật ký Kiểm toán Bất biến (Append-Only SHA-256 Hash Chain)',
      'NhatKyKiemToan',
      ['ID', 'Thời gian', 'Hành động', 'Tác nhân', 'Đối tượng', 'Chi tiết', 'Kết quả', 'EntryHash (SHA-256)'],
      (data.items || []).map((a) => [
        String(a.id), new Date(a.createdAt).toLocaleString('vi-VN'), a.action, a.actor || '',
        a.target || '', a.detail || '—', a.allowed === true ? 'ALLOW' : a.allowed === false ? 'DENY' : 'INFO',
        a.entryHash || '—'
      ]),
      'nhat-ky-kiem-toan-sha256',
      `Trang ${data.page}/${data.totalPages} · Tổng ${data.total} bản ghi nhật ký`
    ),
    onExportPdf: () => exportTablePdf(
      'NHẬT KÝ KIỂM TOÁN BẤT BIẾN (SHA-256 HASH CHAIN)',
      `Trang ${data.page}/${data.totalPages} · Tổng ${data.total} bản ghi`,
      ['ID', 'Thời gian', 'Hành động', 'Tác nhân', 'Đối tượng', 'Chi tiết', 'Kết quả'],
      (data.items || []).map((a) => [
        String(a.id), new Date(a.createdAt).toLocaleString('vi-VN'), a.action, a.actor || '',
        a.target || '', a.detail || '—', a.allowed === true ? 'ALLOW' : a.allowed === false ? 'DENY' : 'INFO'
      ]),
      true,
      'nhat-ky-kiem-toan-sha256'
    )
  }, [data]);

  const verifyChain = async () => {
    try {
      const res = await apiFetch('/api/v1/audit-logs/verify-chain');
      setChainStatus(res);
      onNotify?.(res.valid ? `Chuỗi băm SHA-256 hợp lệ (${res.hashedLogs} bản ghi)` : `Phát hiện sai lệch tại ID ${res.brokenAtId}`, !res.valid);
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Nhật ký Kiểm toán Bất biến (Append-Only SHA-256 Hash Chain)</h2>
          {chainStatus && (
            <div style={{ marginTop: 4 }}>
              <span className={`badge ${chainStatus.valid ? 'badge-green' : 'badge-red'}`}>
                {chainStatus.status} · Đã kiểm chứng {chainStatus.hashedLogs}/{chainStatus.totalLogs} bản ghi
              </span>
            </div>
          )}
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={verifyChain}>
          Xác minh Toàn vẹn Hash Chain
        </button>
      </div>

      <DataToolbar
        searchValue={q}
        onSearchChange={(val) => { setQ(val); setPage(1); }}
        searchPlaceholder="Tìm tác nhân, đối tượng, chi tiết..."
        page={data.page}
        totalPages={data.totalPages}
        total={data.total}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={(sz) => { setPageSize(sz); setPage(1); }}
        onNotify={onNotify}
        extraFilters={(
          <>
            <select className="select" value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }}>
              <option value="">Tất cả hành động</option>
              {(data.actions || []).map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
            <select className="select" value={result} onChange={(e) => { setResult(e.target.value); setPage(1); }}>
              <option value="">Tất cả kết quả</option>
              <option value="ALLOW">ALLOW</option>
              <option value="DENY">DENY</option>
            </select>
          </>
        )}
      />

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>ID</th>
              <th>Thời gian</th>
              <th>Hành động</th>
              <th>Tác nhân</th>
              <th>Đối tượng</th>
              <th>Chi tiết</th>
              <th>Kết quả</th>
              <th>EntryHash (SHA-256)</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((a) => (
              <tr key={a.id}>
                <td className="mono">{a.id}</td>
                <td className="mono" style={{ fontSize: 11.5 }}>{new Date(a.createdAt).toLocaleString('vi-VN')}</td>
                <td><span className="badge badge-slate">{a.action}</span></td>
                <td>{a.actor}</td>
                <td className="mono">{a.target}</td>
                <td>{a.detail || '—'}</td>
                <td>
                  {a.allowed === true ? <span className="badge badge-green">ALLOW</span>
                    : a.allowed === false ? <span className="badge badge-red">DENY</span>
                      : <span className="badge badge-slate">INFO</span>}
                </td>
                <td className="mono" style={{ fontSize: 11, color: '#64748b' }}>
                  {a.entryHash ? `${a.entryHash.slice(0, 12)}…` : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
