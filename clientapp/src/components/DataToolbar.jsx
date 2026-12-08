import React from 'react';
import { downloadBinary } from '../api';

export function DataToolbar({
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Tìm kiếm...',
  page = 1,
  totalPages = 1,
  total = 0,
  pageSize = 15,
  onPageChange,
  onPageSizeChange,
  onCreate,
  createLabel = '+ Thêm mới',
  extraFilters = null,
  onNotify
}) {
  const handleExport = async (url, filename) => {
    try {
      await downloadBinary(url, filename);
      onNotify?.(`Đã tải xuống ${filename}`);
    } catch (err) {
      onNotify?.(err.message, true);
    }
  };

  return (
    <div>
      <div className="toolbar">
        <div className="toolbar-left">
          <input
            type="text"
            className="input"
            style={{ minWidth: 230 }}
            value={searchValue}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
          />
          {extraFilters}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-outline-teal btn-sm"
            onClick={() => handleExport('/api/v1/export/rbac.xlsx', 'minirbac-phan-quyen.xlsx')}
          >
            Xuất Excel (.xlsx)
          </button>
          <button
            type="button"
            className="btn btn-outline-teal btn-sm"
            onClick={() => handleExport('/api/v1/export/rbac-matrix.pdf', 'minirbac-audit-matrix.pdf')}
          >
            In / Tải PDF
          </button>
          {onCreate && (
            <button type="button" className="btn btn-primary btn-sm" onClick={onCreate}>
              {createLabel}
            </button>
          )}
        </div>
      </div>

      {onPageChange && (
        <div className="pagination" style={{ marginTop: 0, marginBottom: 10 }}>
          <div>
            Trang <strong>{page}</strong> / <strong>{totalPages}</strong> · Tổng <strong>{total}</strong> bản ghi
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span>Hiển thị</span>
            <select
              className="select"
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
            >
              <option value={15}>15 dòng/trang</option>
              <option value={25}>25 dòng/trang</option>
              <option value={50}>50 dòng/trang</option>
            </select>
            <button
              type="button"
              className="btn btn-sm"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
            >
              Trước
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
            >
              Sau
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
