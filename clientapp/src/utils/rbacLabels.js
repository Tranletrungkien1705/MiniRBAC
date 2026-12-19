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

export const ACTION_VERB_VI = {
  VIEW: 'Xem dữ liệu',
  READ: 'Xem dữ liệu',
  LIST: 'Tra cứu danh sách',
  CREATE: 'Tạo mới',
  EDIT: 'Chỉnh sửa',
  UPDATE: 'Cập nhật',
  DELETE: 'Xóa dữ liệu',
  APPROVE: 'Phê duyệt',
  REJECT: 'Từ chối',
  EXPORT: 'Xuất dữ liệu',
  MANAGE: 'Quản trị cấu hình',
  CLOSE: 'Đóng / Nghiệm thu',
  RUN: 'Thực thi',
  ALLOCATE: 'Cấp phát',
  ISSUE: 'Phát hành',
  CONFIRM: 'Xác nhận',
  EXECUTE: 'Thực thi',
  RELEASE: 'Phê duyệt giải ngân',
  PAID: 'Xác nhận thanh toán',
  DESIGN: 'Thiết kế biểu mẫu',
  PUBLISH: 'Phát hành',
  REVIEW: 'Thẩm định & duyệt',
  ADJUST: 'Điều chỉnh',
  SIGN: 'Ký số',
};

export const ROLE_TYPE_VI = {
  BUSINESS: 'Vai trò nghiệp vụ',
  TECHNICAL: 'Vai trò kỹ thuật',
  SYSTEM: 'Vai trò hệ thống',
  EMERGENCY: 'Vai trò khẩn cấp',
  ADMIN: 'Vai trò quản trị',
};

export const EMPLOYMENT_TYPE_VI = {
  FULLTIME: 'Nhân viên chính thức',
  PARTTIME: 'Bán thời gian',
  CONTRACTOR: 'Cộng tác viên / Nhà thầu',
  INTERN: 'Thực tập sinh',
  DEALER: 'Đại lý / Đối tác',
};

export const USER_STATUS_VI = {
  ACTIVE: 'Đang hoạt động',
  ON_LEAVE: 'Đang nghỉ phép',
  SUSPENDED: 'Tạm khóa',
  OFFBOARDED: 'Đã nghỉ việc',
  INACTIVE: 'Ngừng hoạt động',
};

export const UNIT_TYPE_VI = {
  COMPANY: 'Toàn tập đoàn',
  HEADQUARTERS: 'Trụ sở chính',
  HQ: 'Trụ sở chính',
  REGION: 'Khu vực',
  BRANCH: 'Chi nhánh / Showroom',
  SHOWROOM: 'Showroom / Chi nhánh',
  WAREHOUSE: 'Kho vận',
  WORKSHOP: 'Xưởng dịch vụ',
  SERVICE: 'Xưởng dịch vụ',
  DEPARTMENT: 'Phòng ban',
  SYSTEM: 'Hệ thống',
  APP: 'Ứng dụng',
};

export const AUDIT_ACTION_VI = {
  'JIT.REQUESTED': 'Gửi đề nghị cấp quyền tạm thời',
  'JIT.MANAGER_APPROVED': 'Quản lý trực tiếp phê duyệt',
  'JIT.SECURITY_APPROVED': 'Bộ phận Bảo mật phê duyệt',
  'JIT.PROVISIONED': 'Kích hoạt quyền tạm thời',
  'JIT.AUTO_REVOKED': 'Thu hồi quyền tạm thời',
  'JIT.AUTO_EXPIRED': 'Hết hạn & tự thu hồi quyền',
  'JIT.ASSIGNMENT_EXPIRED': 'Hết hạn phân quyền tạm thời',
  'JIT.REJECTED': 'Từ chối đề nghị cấp quyền',
  'BREAK_GLASS.REQUESTED': 'Yêu cầu nâng quyền khẩn cấp',
  'BREAK_GLASS.APPROVED_L1': 'Phê duyệt khẩn cấp cấp 1',
  'BREAK_GLASS.ACTIVATED': 'Đồng duyệt cấp 2 & kích hoạt khẩn cấp',
  'BREAK_GLASS.REVOKED': 'Thu hồi / Hủy phiên khẩn cấp',
  'BREAK_GLASS.AUTO_EXPIRED': 'Tự động đóng phiên khẩn cấp hết hạn',
  'BREAK_GLASS.POST_REVIEWED': 'Hoàn tất hậu kiểm sau sự cố',
  CHECK: 'Kiểm tra quyền truy cập',
  GRANT: 'Cấp quyền cho vai trò',
  REVOKE: 'Thu hồi quyền khỏi vai trò',
  ASSIGN: 'Gán vai trò cho nhân sự',
  UNASSIGN: 'Gỡ vai trò khỏi nhân sự',
  'JML.LEAVER_REVOKE': 'Thu hồi quyền khi nhân sự nghỉ việc',
  'REVIEW.CAMPAIGN_CREATE': 'Tạo đợt rà soát định kỳ',
  'REVIEW.CAMPAIGN_COMPLETE': 'Hoàn tất đợt rà soát định kỳ',
  'REVIEW.CERTIFY': 'Xác nhận giữ nguyên quyền',
  'REVIEW.REVOKE': 'Thu hồi quyền qua rà soát',
  'REVIEW.ESCALATE': 'Chuyển cấp xử lý rà soát',
  'PERMISSION.CREATE': 'Tạo mới quyền chức năng',
  'PERMISSION.DELETE': 'Xóa quyền chức năng',
  'ROLE.DELETE': 'Xóa vai trò',
  'USER.DELETE': 'Xóa nhân sự',
  'ORG.DELETE': 'Xóa tổ chức',
  'ORG.KEY_ROTATE': 'Xoay vòng khóa bảo mật',
  'SCOPE.DELETE': 'Xóa phạm vi đơn vị',
  'SOD.DELETE': 'Xóa quy tắc xung đột',
  'ABAC.DELETE': 'Xóa chính sách truy cập',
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
  FORM: 'Biểu mẫu & Ấn chỉ',
  PROCUREMENT: 'Mua sắm & NCC',
  TREASURY: 'Ngân quỹ & Thanh toán',
  VEHICLE: 'Quản lý Xe & VIN',
  WARRANTY: 'Bảo hành & Bồi thường',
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

export function translateActionVerb(val, permCode = '') {
  const k = String(val || '').trim().toUpperCase();
  if (k && k !== 'VIEW' && ACTION_VERB_VI[k]) return ACTION_VERB_VI[k];
  const suffix = String(permCode || '').trim().split('.').pop()?.toUpperCase();
  if (suffix && ACTION_VERB_VI[suffix]) return ACTION_VERB_VI[suffix];
  return ACTION_VERB_VI[k] || val || 'Xem dữ liệu';
}

export function translateRoleType(val) {
  const k = String(val || '').trim().toUpperCase();
  return ROLE_TYPE_VI[k] || val || 'Vai trò nghiệp vụ';
}

export function translateEmploymentType(val) {
  const k = String(val || '').trim().toUpperCase();
  return EMPLOYMENT_TYPE_VI[k] || val || 'Nhân viên chính thức';
}

export function translateUserStatus(val) {
  const k = String(val || '').trim().toUpperCase();
  return USER_STATUS_VI[k] || val || 'Đang hoạt động';
}

export function translateUnitType(val) {
  const k = String(val || '').trim().toUpperCase();
  return UNIT_TYPE_VI[k] || val || 'Đơn vị';
}

export function translateAuditAction(val) {
  const raw = String(val || '').trim();
  const k = raw.toUpperCase();
  return AUDIT_ACTION_VI[k] || raw || 'Thao tác hệ thống';
}

export function translateAuditResult(allowed) {
  if (allowed === false) return 'Từ chối hoặc Thu hồi';
  if (allowed === true) return 'Hợp lệ';
  return 'Ghi nhận thông tin';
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
  const resolveMapLabel = (mapObj, code) => {
    const val = mapObj?.[code];
    return typeof val === 'string' ? val : val?.name;
  };
  const leftLabel = rule?.leftName || resolveMapLabel(rolesMap, leftCode) || resolveMapLabel(permsMap, leftCode) || m[3].trim();
  const rightLabel = rule?.rightName || resolveMapLabel(rolesMap, rightCode) || resolveMapLabel(permsMap, rightCode) || m[4].trim();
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
  } catch (err) {
    console.debug('[MiniRBAC] BroadcastChannel subscribe unavailable:', err?.message || err);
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
  } catch (err) {
    console.warn('[MiniRBAC] SSE realtime stream unavailable:', err?.message || err);
  }

  const onWindowEvt = (ev) => {
    if (!closed) onEvent(ev?.detail || { type: 'window' });
  };
  window.addEventListener('vinacore:rbac-updated', onWindowEvt);

  return () => {
    closed = true;
    try { bc?.close(); } catch (err) { console.debug('[MiniRBAC] BroadcastChannel close error:', err?.message || err); }
    try { es?.close(); } catch (err) { console.debug('[MiniRBAC] EventSource close error:', err?.message || err); }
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
  } catch (err) {
    console.debug('[MiniRBAC] BroadcastChannel notify unavailable:', err?.message || err);
  }
  try {
    window.dispatchEvent(new CustomEvent('vinacore:rbac-updated', { detail: payload }));
  } catch (err) {
    console.debug('[MiniRBAC] CustomEvent dispatch failed:', err?.message || err);
  }
}
