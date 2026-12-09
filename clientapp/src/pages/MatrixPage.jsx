import React, { useEffect, useMemo, useState } from 'react';
import { apiFetch, exportTablePdf, exportTableXlsx } from '../api';
import { DataToolbar } from '../components/DataToolbar';
import { useVinaPageExport } from '../vinacore-ui';

export function MatrixPage({ onNotify }) {
  const [matrix, setMatrix] = useState({ roles: [], permissions: [], grants: [] });
  const [q, setQ] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [busyKey, setBusyKey] = useState('');

  const load = async () => {
    try {
      const res = await apiFetch('/api/matrix');
      setMatrix(res);
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  useEffect(() => { load(); }, []);

  const grantSet = useMemo(() => {
    const s = new Set();
    for (const g of matrix.grants || []) s.add(`${g.roleCode}::${g.permissionCode}`);
    return s;
  }, [matrix.grants]);

  const modules = useMemo(() => {
    const set = new Set((matrix.permissions || []).map((p) => p.module || 'General'));
    return Array.from(set).sort();
  }, [matrix.permissions]);

  const filteredPerms = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (matrix.permissions || []).filter((p) => {
      if (moduleFilter && (p.module || 'General') !== moduleFilter) return false;
      if (term && !p.code.toLowerCase().includes(term) && !p.name.toLowerCase().includes(term)) return false;
      return true;
    });
  }, [matrix.permissions, q, moduleFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredPerms.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = filteredPerms.slice((safePage - 1) * pageSize, safePage * pageSize);

  useVinaPageExport({
    title: 'Ma trận Phân quyền RBAC',
    onExportExcel: () => {
      const roles = matrix.roles || [];
      const headers = ['Mã quyền', 'Mô tả', 'Phân hệ', 'PII', ...roles.map((r) => r.code)];
      const rows = filteredPerms.map((p) => [
        p.code, p.name, p.module || 'General', p.dataClassification || 'INTERNAL',
        ...roles.map((r) => (grantSet.has(`${r.code}::${p.code}`) ? 'ALLOW' : '—'))
      ]);
      return exportTableXlsx(
        'Ma trận Phân quyền RBAC (Vai trò × Quyền chức năng)',
        'MaTranRBAC',
        headers,
        rows,
        'ma-tran-phan-quyen-rbac',
        `Tổng ${filteredPerms.length} quyền × ${roles.length} vai trò`
      );
    },
    onExportPdf: () => {
      const roles = matrix.roles || [];
      const headers = ['Mã quyền', 'Phân hệ', 'PII', ...roles.map((r) => r.code)];
      const rows = filteredPerms.map((p) => [
        p.code, p.module || 'General', p.dataClassification || 'INTERNAL',
        ...roles.map((r) => (grantSet.has(`${r.code}::${p.code}`) ? 'ALLOW' : '—'))
      ]);
      return exportTablePdf(
        'MA TRẬN PHÂN QUYỀN RBAC (VAI TRÒ × QUYỀN)',
        `Tổng ${filteredPerms.length} quyền × ${roles.length} vai trò${moduleFilter ? ` · Phân hệ: ${moduleFilter}` : ''}`,
        headers,
        rows,
        true,
        'ma-tran-phan-quyen-rbac'
      );
    }
  }, [matrix, filteredPerms, grantSet, moduleFilter]);

  const toggleGrant = async (roleCode, permCode) => {
    const key = `${roleCode}::${permCode}`;
    const has = grantSet.has(key);
    setBusyKey(key);
    try {
      await apiFetch(`/api/roles/${encodeURIComponent(roleCode)}/${has ? 'revoke' : 'grant'}`, {
        method: 'POST',
        body: JSON.stringify({ permissionCode: permCode })
      });
      onNotify?.(has ? `Đã thu hồi ${permCode} khỏi ${roleCode}` : `Đã cấp ${permCode} cho ${roleCode}`);
      await load();
    } catch (err) {
      onNotify?.(err.message, true);
    } finally {
      setBusyKey('');
    }
  };

  return (
    <div className="card">
      <div className="card-header">
        <h2 className="card-title">Ma trận Phân quyền RBAC (Vai trò × Quyền chức năng)</h2>
      </div>

      <DataToolbar
        searchValue={q}
        onSearchChange={(val) => { setQ(val); setPage(1); }}
        searchPlaceholder="Lọc mã quyền hoặc mô tả..."
        page={safePage}
        totalPages={totalPages}
        total={filteredPerms.length}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={(sz) => { setPageSize(sz); setPage(1); }}
        onNotify={onNotify}
        extraFilters={(
          <select
            className="select"
            value={moduleFilter}
            onChange={(e) => { setModuleFilter(e.target.value); setPage(1); }}
          >
            <option value="">Tất cả phân hệ</option>
            {modules.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        )}
      />

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Mã quyền</th>
              <th>Mô tả</th>
              <th>Phân hệ</th>
              <th>PII</th>
              {(matrix.roles || []).map((r) => (
                <th key={r.code} style={{ textAlign: 'center' }}>{r.code}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pageRows.map((p) => (
              <tr key={p.code}>
                <td className="mono" style={{ fontWeight: 700 }}>{p.code}</td>
                <td>{p.name}</td>
                <td><span className="badge badge-blue">{p.module || 'General'}</span></td>
                <td><span className="badge badge-slate">{p.dataClassification || 'INTERNAL'}</span></td>
                {(matrix.roles || []).map((r) => {
                  const key = `${r.code}::${p.code}`;
                  const has = grantSet.has(key);
                  return (
                    <td key={key} style={{ textAlign: 'center' }}>
                      <button
                        type="button"
                        disabled={busyKey === key}
                        className={`btn btn-sm ${has ? 'btn-primary' : ''}`}
                        onClick={() => toggleGrant(r.code, p.code)}
                        title={has ? 'Click để thu hồi' : 'Click để cấp quyền'}
                      >
                        {has ? 'ALLOW' : '—'}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
