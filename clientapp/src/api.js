let onUnauthorized = null;

export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}

export async function apiFetch(url, options = {}) {
  const res = await fetch(url, {
    credentials: 'include',
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    if (res.status === 401 && !String(url).startsWith('/api/auth/')) {
      onUnauthorized?.();
    }
    const err = new Error(data?.error || data?.message || `HTTP ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export function slugifyFileName(text) {
  return String(text || 'bao-cao')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'bao-cao';
}

export async function downloadBinary(url, fallbackName, options = {}, guard = null) {
  guard?.();
  const res = await fetch(url, { credentials: 'include', ...options });
  guard?.();
  if (!res.ok) {
    if (res.status === 401) {
      onUnauthorized?.();
    }
    let msg = `Tải file thất bại (HTTP ${res.status})`;
    try {
      const j = await res.json();
      if (j?.error) msg = j.error;
    } catch (parseErr) {
      console.warn('[MiniRBAC] Phản hồi lỗi không phải JSON:', parseErr?.message || parseErr);
    }
    throw new Error(msg);
  }
  guard?.();
  const blob = await res.blob();
  guard?.();
  const cd = res.headers.get('content-disposition') || '';
  const m = cd.match(/filename\*?=(?:UTF-8'')?["']?([^"';]+)["']?/i);
  const fileName = m ? decodeURIComponent(m[1]) : fallbackName;
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = fileName;
  try {
    document.body.appendChild(a);
    guard?.();
    a.click();
  } finally {
    a.remove();
    URL.revokeObjectURL(href);
  }
}

export function exportTableXlsx(title, sheetName, columns, rows, fileName, subtitle = '', lifecycle = {}) {
  const base = slugifyFileName(fileName || title);
  return downloadBinary('/api/v1/export/table.xlsx', `${base}.xlsx`, {
    method: 'POST',
    ...(lifecycle.noReplay ? { _vcRefreshRetried: true } : {}),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, subtitle, sheetName, columns, rows, fileName: `${base}.xlsx` })
  }, lifecycle.guard);
}

export function exportTablePdf(title, subtitle, columns, rows, landscape = false, fileName = '', lifecycle = {}) {
  const base = slugifyFileName(fileName || title);
  return downloadBinary('/api/v1/export/table.pdf', `${base}.pdf`, {
    method: 'POST',
    ...(lifecycle.noReplay ? { _vcRefreshRetried: true } : {}),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, subtitle, columns, rows, landscape, fileName: `${base}.pdf` })
  }, lifecycle.guard);
}
