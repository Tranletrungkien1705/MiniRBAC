import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch, exportTablePdf, exportTableXlsx } from '../api';
import { DataToolbar } from '../components/DataToolbar';
import { useVinaPageExport } from '../vinacore-ui';
import {
  notifyRbacChanged,
  subscribeRbacRealtime,
  translateModule,
  translatePiiClass
} from '../utils/rbacLabels';

export function MatrixPage({ onNotify }) {
  const [matrix, setMatrix] = useState({ roles: [], permissions: [], grants: [] });
  const [q, setQ] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [busyKey, setBusyKey] = useState('');
  const [lastSyncedAt, setLastSyncedAt] = useState(null);

  const load = useCallback(async (silent = false) => {
    try {
      const res = await apiFetch(`/api/matrix?_t=${Date.now()}`, { cache: 'no-store' });
      setMatrix(res);
      setLastSyncedAt(res?.updatedAtUtc || new Date().toISOString());
    } catch (err) {
      if (!silent) onNotify?.(err.message, true);
    }
  }, [onNotify]);

  useEffect(() => {
    load();
    return subscribeRbacRealtime((evt) => {
      if (!evt?.type || evt.type.startsWith('matrix') || evt.type.startsWith('role') || evt.type.startsWith('permission') || evt.type === 'broadcast' || evt.type === 'window') {
        load(true);
      }
    });
  }, [load]);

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
      const headers = ['Quyền chức năng', 'Phân hệ', 'Phân loại dữ liệu', ...roles.map((r) => r.name || r.code)];
      const rows = filteredPerms.map((p) => [
        p.name || p.code, translateModule(p.module), translatePiiClass(p.dataClassification),
        ...roles.map((r) => (grantSet.has(`${r.code}::${p.code}`) ? 'Đã cấp' : 'Chưa cấp'))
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
      const headers = ['Quyền chức năng', 'Phân hệ', 'Phân loại dữ liệu', ...roles.map((r) => r.name || r.code)];
      const rows = filteredPerms.map((p) => [
        p.name || p.code, translateModule(p.module), translatePiiClass(p.dataClassification),
        ...roles.map((r) => (grantSet.has(`${r.code}::${p.code}`) ? 'Đã cấp' : '—'))
      ]);
      return exportTablePdf(
        'MA TRẬN PHÂN QUYỀN RBAC (VAI TRÒ × QUYỀN)',
        `Tổng ${filteredPerms.length} quyền × ${roles.length} vai trò${moduleFilter ? ` · Phân hệ: ${translateModule(moduleFilter)}` : ''}`,
        headers,
        rows,
        true,
        'ma-tran-phan-quyen-rbac'
      );
    }
  }, [matrix, filteredPerms, grantSet, moduleFilter]);

  const roleNameMap = useMemo(() => {
    const map = {};
    for (const r of matrix.roles || []) map[r.code] = r.name || r.code;
    return map;
  }, [matrix.roles]);

  const permNameMap = useMemo(() => {
    const map = {};
    for (const p of matrix.permissions || []) map[p.code] = p.name || p.code;
    return map;
  }, [matrix.permissions]);

  const toggleGrant = async (roleCode, permCode) => {
    const key = `${roleCode}::${permCode}`;
    const has = grantSet.has(key);
    const prevGrants = matrix.grants || [];
    const nextGrants = has
      ? prevGrants.filter((g) => !(g.roleCode === roleCode && g.permissionCode === permCode))
      : [...prevGrants, { roleCode, permissionCode: permCode }];

    // Optimistic state flip so clicking any position reacts immediately
    setMatrix((m) => ({ ...m, grants: nextGrants }));
    setBusyKey(key);
    try {
      await apiFetch(`/api/roles/${encodeURIComponent(roleCode)}/${has ? 'revoke' : 'grant'}`, {
        method: 'POST',
        body: JSON.stringify({ permissionCode: permCode })
      });
      const rLabel = roleNameMap[roleCode] || roleCode;
      const pLabel = permNameMap[permCode] || permCode;
      onNotify?.(has ? `Đã thu hồi quyền "${pLabel}" khỏi "${rLabel}"` : `Đã cấp quyền "${pLabel}" cho "${rLabel}"`);
      notifyRbacChanged({ type: 'matrix.changed', roleCode, permissionCode: permCode, granted: !has });
      setLastSyncedAt(new Date().toISOString());
      load(true);
    } catch (err) {
      setMatrix((m) => ({ ...m, grants: prevGrants }));
      onNotify?.(err.message, true);
    } finally {
      setBusyKey('');
    }
  };

  return (
    <div className="card">
      <div className="card-header">
        <div>
          <h2 className="card-title">Ma trận Phân quyền RBAC (Vai trò × Quyền chức năng)</h2>
          <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
            Đồng bộ thời gian thực · Nhấn trực tiếp vào từng ô để cấp hoặc thu hồi quyền
            {lastSyncedAt ? ` · Cập nhật lúc ${new Date(lastSyncedAt).toLocaleTimeString('vi-VN')}` : ''}
          </div>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => load()}>Làm mới</button>
      </div>

      <DataToolbar
        searchValue={q}
        onSearchChange={(val) => { setQ(val); setPage(1); }}
        searchPlaceholder="Tìm tên hoặc mô tả quyền..."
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
            {modules.map((m) => <option key={m} value={m}>{translateModule(m)}</option>)}
          </select>
        )}
      />

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th style={{ minWidth: 165 }}>Quyền chức năng</th>
              <th style={{ minWidth: 120 }}>Phân hệ &amp; Độ nhạy</th>
              {(matrix.roles || []).map((r) => (
                <th key={r.code} style={{ textAlign: 'center', minWidth: 80, padding: '8px 6px', fontSize: 11.8 }} title={r.code}>
                  {r.name || r.code}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pageRows.map((p) => (
              <tr key={p.code}>
                <td>
                  <div style={{ fontWeight: 700, color: '#0f172a' }}>{p.name || p.code}</div>
                  <div className="cell-sub tnum">{p.code}</div>
                </td>
                <td>
                  <div><span className="badge badge-blue">{translateModule(p.module)}</span></div>
                  <div style={{ marginTop: 4 }}><span className="badge badge-slate">{translatePiiClass(p.dataClassification)}</span></div>
                </td>
                {(matrix.roles || []).map((r) => {
                  const key = `${r.code}::${p.code}`;
                  const has = grantSet.has(key);
                  return (
                    <td key={key} style={{ textAlign: 'center', padding: '6px 5px' }}>
                      <button
                        type="button"
                        disabled={busyKey === key}
                        className={`btn btn-sm ${has ? 'btn-primary' : ''}`}
                        style={{ opacity: busyKey === key ? 0.72 : 1, padding: '4px 7px', fontSize: 11.2 }}
                        onClick={() => toggleGrant(r.code, p.code)}
                        title={has ? `Thu hồi "${p.name || p.code}" khỏi "${r.name || r.code}"` : `Cấp "${p.name || p.code}" cho "${r.name || r.code}"`}
                      >
                        {has ? 'Đã cấp' : 'Chưa'}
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
