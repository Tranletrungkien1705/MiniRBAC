export const SEVERITY_VI = {
  CRITICAL: 'Nghiêm trọng',
  HIGH: 'Cao',
  MEDIUM: 'Trung bình',
  LOW: 'Thấp',
};

export const ENFORCEMENT_VI = {
  HARD_BLOCK: 'Chặn tuyệt đối',
  REQUIRE_MITIGATION: 'Cần kiểm soát bù đắp',
  WARN: 'Cảnh báo',
  AUDIT_ONLY: 'Chỉ ghi nhật ký',
};

export const PII_CLASS_VI = {
  SENSITIVE_PII: 'Dữ liệu nhạy cảm cao',
  BASIC_PII: 'Dữ liệu cá nhân cơ bản',
  FINANCIAL_CRITICAL: 'Dữ liệu tài chính trọng yếu',
  INTERNAL: 'Nội bộ',
  PUBLIC: 'Công khai',
};

export const JIT_STATUS_VI = {
  Requested: 'Chờ Quản lý duyệt',
  ManagerApproved: 'Quản lý đã duyệt · Chờ Bảo mật',
  SecurityApproved: 'Bảo mật đã duyệt · Chờ cấp phát',
  Provisioned: 'Đang hiệu lực (tạm thời)',
  AutoRevoked: 'Đã tự thu hồi / Hết hạn',
  Rejected: 'Đã từ chối',
};

export const BG_STATUS_VI = {
  REQUESTED: 'Chờ duyệt Cấp 1',
  PENDING_L2: 'Đã duyệt L1 · Chờ đồng duyệt L2',
  ACTIVE_EMERGENCY: 'Đang kích hoạt khẩn cấp',
  POST_REVIEW_PENDING: 'Đã thu hồi · Chờ hậu kiểm',
  AUDITED_CLOSED: 'Đã hậu kiểm & Đóng hồ sơ',
  VIOLATION_FLAGGED: 'Hậu kiểm phát hiện vi phạm',
  REJECTED: 'Đã hủy / Từ chối',
};

export const POST_REVIEW_VI = {
  PASSED: 'Đạt — hợp lệ theo biên bản sự cố',
  VIOLATION: 'Vi phạm — vượt phạm vi thao tác',
};

export const DECISION_VI = {
  ALLOW: 'Cho phép thực thi',
  DENY: 'Từ chối truy cập',
};

export const ABAC_EFFECT_VI = {
  ALLOW: 'Cho phép có điều kiện',
  DENY: 'Phủ quyết tuyệt đối',
};

export const ABAC_OUTCOME_VI = {
  PASSED: 'Đạt điều kiện',
  DENIED: 'Bị từ chối tuyệt đối',
  FAILED_SELF_APPROVE: 'Chặn tự phê duyệt',
  FAILED_MFA: 'Thiếu xác thực MFA',
  FAILED_OFF_HOURS: 'Ngoài khung giờ quy định',
  FAILED_AMOUNT_LIMIT: 'Vượt hạn mức phê duyệt',
  FAILED_IP: 'IP ngoài dải mạng tin cậy',
};

export const MODULE_VI = {
  General: 'Dùng chung',
  GENERAL: 'Dùng chung',
  SALES: 'Kinh doanh & Bán hàng',
  SERVICE: 'Dịch vụ & Bảo dưỡng',
  PARTS: 'Phụ tùng & Kho',
  FINANCE: 'Tài chính & Kế toán',
  CRM: 'Chăm sóc khách hàng',
  HR: 'Nhân sự & Tiền lương',
  SYSTEM: 'Quản trị hệ thống',
  DMS: 'Quản trị Đại lý',
  ECLAIM: 'Bảo hiểm & Bồi thường',
  PO: 'Mua hàng & Cung ứng',
  AUTH: 'Xác thực & Phiên',
  AUDIT: 'Kiểm toán & Tuân thủ',
};

export function translateSeverity(val) {
  const k = String(val || '').trim().toUpperCase();
  return SEVERITY_VI[k] || val || 'Cảnh báo';
}

export function translateEnforcement(val) {
  const k = String(val || '').trim().toUpperCase();
  return ENFORCEMENT_VI[k] || val || 'Cảnh báo';
}

export function translatePiiClass(val) {
  const k = String(val || '').trim().toUpperCase();
  return PII_CLASS_VI[k] || val || 'Nội bộ';
}

export function translateModule(val) {
  const k = String(val || '').trim();
  return MODULE_VI[k] || MODULE_VI[k.toUpperCase()] || k || 'Dùng chung';
}

export function translateJitStatus(val) {
  const k = String(val || '').trim();
  return JIT_STATUS_VI[k] || val || '—';
}

export function translateBreakGlassStatus(val) {
  const k = String(val || '').trim().toUpperCase();
  return BG_STATUS_VI[k] || val || '—';
}

export function translatePostReview(val) {
  const k = String(val || '').trim().toUpperCase();
  return POST_REVIEW_VI[k] || val || 'Chưa hậu kiểm';
}

export function translateReasonCode(code) {
  const raw = String(code || '').trim();
  const head = raw.split(':')[0].toUpperCase();
  switch (head) {
    case 'ALLOW': return 'Hợp lệ theo toàn bộ 5 tầng chính sách';
    case 'RBAC_GRANTED': return 'Đã được cấp quyền trong ma trận phân quyền';
    case 'TENANT_INACTIVE': return 'Tổ chức đang tạm ngưng hoạt động';
    case 'SUBJECT_INACTIVE': return 'Tài khoản nhân sự đã ngừng hoạt động hoặc bị khóa';
    case 'EXPLICIT_DENY': return 'Bị chặn bởi chính sách từ chối tuyệt đối';
    case 'RBAC_NOT_GRANTED': return 'Vai trò hiện tại chưa được cấp quyền này';
    case 'OUT_OF_SCOPE': return 'Ngoài phạm vi đơn vị / chi nhánh được phân công';
    case 'ABAC_SELF_APPROVE': return 'Vi phạm quy tắc chống tự phê duyệt';
    case 'ABAC_MFA_REQUIRED': return 'Chưa xác thực 2 lớp (MFA)';
    case 'ABAC_OFF_HOURS': return 'Ngoài khung giờ làm việc cho phép';
    case 'ABAC_AMOUNT_LIMIT': return 'Giá trị giao dịch vượt hạn mức được duyệt';
    case 'ABAC_IP_RESTRICTED': return 'Địa chỉ IP nằm ngoài vùng tin cậy';
    default: return raw || 'Chưa xác định';
  }
}

export function resolveEntityName(code, mapObj) {
  if (!code) return '—';
  const raw = String(code).trim();
  if (!mapObj) return raw;
  return mapObj[raw] || mapObj[raw.toUpperCase()] || raw;
}

export function userOptionLabel(u) {
  if (!u) return '';
  const name = u.fullName && u.fullName !== u.userKey ? u.fullName : u.userKey;
  const sub = u.jobTitle || u.departmentUnitCode || u.department || '';
  return sub ? `${name} — ${sub} (${u.userKey})` : `${name} (${u.userKey})`;
}

/**
 * Converts legacy encoded SoD summary lines (e.g. "[CRITICAL] SOD-PO-01: PO.CREATE ⚔ PO.APPROVE")
 * into readable Vietnamese using rule/permission/role lookup maps when needed.
 */
export function translateSodSummaryEntry(entry, { rulesMap = {}, permsMap = {}, rolesMap = {} } = {}) {
  const txt = String(entry || '').trim();
  if (!txt) return '';
  const m = txt.match(/^\[(CRITICAL|HIGH|MEDIUM|LOW)\]\s*([^:]+):\s*(.+?)\s*(?:⚔|vs)\s*(.+)$/i);
  if (!m) {
    return txt
      .replace(/\[CRITICAL\]/gi, '[Nghiêm trọng]')
      .replace(/\[HIGH\]/gi, '[Cao]')
      .replace(/\[MEDIUM\]/gi, '[Trung bình]')
      .replace(/\[LOW\]/gi, '[Thấp]');
  }
  const sevVi = translateSeverity(m[1]);
  const ruleKey = m[2].trim().toUpperCase();
  const leftCode = m[3].trim().toUpperCase();
  const rightCode = m[4].trim().toUpperCase();
  const rule = rulesMap[ruleKey];
  const ruleTitle = rule?.ruleName || m[2].trim();
  const leftLabel = rule?.leftName || rolesMap[leftCode]?.name || permsMap[leftCode]?.name || m[3].trim();
  const rightLabel = rule?.rightName || rolesMap[rightCode]?.name || permsMap[rightCode]?.name || m[4].trim();
  return `[${sevVi}] ${ruleTitle}: ${leftLabel} xung đột với ${rightLabel}`;
}

export function subscribeRbacRealtime(onEvent) {
  if (typeof window === 'undefined' || typeof onEvent !== 'function') return () => {};
  let closed = false;
  let bc = null;
  let es = null;

  try {
    if ('BroadcastChannel' in window) {
      bc = new BroadcastChannel('vc-rbac-sync');
      bc.onmessage = (ev) => {
        if (!closed) onEvent(ev?.data || { type: 'broadcast' });
      };
    }
  } catch {
    // ignore unsupported BroadcastChannel
  }

  try {
    if ('EventSource' in window) {
      es = new EventSource('/api/v1/realtime/rbac', { withCredentials: true });
      es.addEventListener('rbac', (ev) => {
        if (closed) return;
        try {
          onEvent(JSON.parse(ev.data || '{}'));
        } catch {
          onEvent({ type: 'sse' });
        }
      });
    }
  } catch {
    // non-fatal fallback if SSE unavailable
  }

  const onWindowEvt = (ev) => {
    if (!closed) onEvent(ev?.detail || { type: 'window' });
  };
  window.addEventListener('vinacore:rbac-updated', onWindowEvt);

  return () => {
    closed = true;
    try { bc?.close(); } catch {}
    try { es?.close(); } catch {}
    window.removeEventListener('vinacore:rbac-updated', onWindowEvt);
  };
}

export function notifyRbacChanged(payload = { type: 'local' }) {
  if (typeof window === 'undefined') return;
  try {
    if ('BroadcastChannel' in window) {
      const bc = new BroadcastChannel('vc-rbac-sync');
      bc.postMessage(payload);
      bc.close();
    }
  } catch {}
  try {
    window.dispatchEvent(new CustomEvent('vinacore:rbac-updated', { detail: payload }));
  } catch {}
}
