export const SCREEN_KEY='minirbac_access_requests';
export const STATUS=[
 ['Requested','Chờ duyệt quản lý','pending'],
 ['ManagerApproved','Chờ duyệt bảo mật','pending'],
 ['SecurityApproved','Chờ cấp quyền','review'],
 ['Provisioned','Phiếu đã cấp','ok'],
 ['AutoRevoked','Đã thu hồi / hết hạn','closed'],
 ['Rejected','Đã từ chối','danger']
];
export const ACTION_LABEL={MANAGER_APPROVE:'Duyệt quản lý',SECURITY_APPROVE:'Duyệt bảo mật',PROVISION:'Cấp quyền JIT',REVOKE:'Thu hồi quyền',REJECT:'Từ chối'};
const NEXT={MANAGER_APPROVE:'ManagerApproved',SECURITY_APPROVE:'SecurityApproved',PROVISION:'Provisioned',REVOKE:'AutoRevoked',REJECT:'Rejected'};
const ALLOWED={Requested:['MANAGER_APPROVE','REJECT'],ManagerApproved:['SECURITY_APPROVE','REJECT'],SecurityApproved:['PROVISION','REJECT'],Provisioned:['REVOKE'],AutoRevoked:[],Rejected:[]};
const ADMIN_ROLES=new Set(['ADMIN','SUPERADMIN','SECURITYOFFICER']);
const REVIEW_ACTIONS=new Set(['MANAGER_APPROVE','SECURITY_APPROVE','PROVISION']);
const names=['requestNo','requesterUserKey','targetUserKey','roleCode','businessReason','status'];
const optional=['scopeUnitCode','sodConflictSummary','sodSeverity','managerApprovedBy','securityApprovedBy','rejectedBy','rejectReason'];
const dates=['managerApprovedAtUtc','securityApprovedAtUtc','provisionedAtUtc','expiresAtUtc','revokedAtUtc'];
const str=v=>typeof v==='string';
const optionalText=v=>v==null||str(v);
const nonempty=v=>str(v)&&v.trim().length>0;
const int=v=>Number.isSafeInteger(v);
const validDate=v=>str(v)&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?$/.test(v)&&Number.isFinite(Date.parse(v));
export const normOrg=v=>str(v)?v.toLowerCase():'';
export const validOrg=v=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(normOrg(v))&&normOrg(v)!=='00000000-0000-0000-0000-000000000000';
export function validIdentity(v){
 return v?.app==='minirbac'&&Array.isArray(v.roles)&&v.roles.every(str)&&['sub','email','name','tenant'].every(k=>optionalText(v[k]));
}
export function actorIdentity(v){
 // /whoami.name may be a display claim, not necessarily ActorOf's Identity.Name.
 if(!validIdentity(v))return null;
 if(v.email!=null)return nonempty(v.email)?v.email.trim():null;
 return v.name==null&&nonempty(v.sub)?v.sub.trim():null;
}
export const isAdmin=v=>validIdentity(v)&&v.roles.some(r=>ADMIN_ROLES.has(r.toUpperCase()));
export function identitySignature(v){
 return validIdentity(v)?JSON.stringify([v.sub??null,v.email??null,v.name??null,v.tenant??null,[...new Set(v.roles)].sort()]):null;
}
export function sameContext(org,currentIdentity,orgReply,identityReply){
 const expected=identitySignature(currentIdentity);
 return !!expected&&validOrg(org)&&normOrg(orgReply?.currentOrgId)===normOrg(org)&&identitySignature(identityReply)===expected;
}
export const queryKey=(org,q)=>JSON.stringify([normOrg(org),q.q.trim(),q.status,q.page,q.pageSize]);
export function validQuery(q){return str(q?.q)&&(['',...STATUS.map(x=>x[0])].includes(q.status))&&int(q.page)&&q.page>=1&&[15,25,50].includes(q.pageSize);}
export function validRow(r,org){
 return r&&validOrg(r.orgId)&&normOrg(r.orgId)===normOrg(org)&&int(r.id)&&r.id>0
  &&names.every(k=>nonempty(r[k]))&&STATUS.some(x=>x[0]===r.status)
  &&optional.every(k=>optionalText(r[k]))&&(r.durationHours==null||(int(r.durationHours)&&r.durationHours>0))
  &&validDate(r.createdAtUtc)&&dates.every(k=>r[k]==null||validDate(r[k]));
}
export function validList(v,org,q){
 if(!validOrg(org)||!validQuery(q)||!v||!int(v.total)||v.total<0||v.page!==q.page||v.pageSize!==q.pageSize||
  v.totalPages!==Math.max(1,Math.ceil(v.total/q.pageSize))||!Array.isArray(v.items))return false;
 const expected=Math.max(0,Math.min(q.pageSize,v.total-(q.page-1)*q.pageSize));
 if(v.items.length!==expected||new Set(v.items.map(r=>r?.id)).size!==v.items.length)return false;
 const term=q.q.trim().toLowerCase();
 return v.items.every((r,i)=>validRow(r,org)&&(!q.status||r.status===q.status)&&
  (!term||[r.requestNo,r.targetUserKey,r.roleCode,r.businessReason].some(x=>x.toLowerCase().includes(term)))&&
  (i===0||v.items[i-1].id>r.id));
}
export const stageLabel=s=>STATUS.find(x=>x[0]===s)?.[1]||'Trạng thái chưa hỗ trợ';
export const stageTone=s=>STATUS.find(x=>x[0]===s)?.[2]||'closed';
export const scopeText=(r,scopeNames={})=>r.scopeUnitCode?(Object.prototype.hasOwnProperty.call(scopeNames,r.scopeUnitCode)?scopeNames[r.scopeUnitCode]:r.scopeUnitCode):'Toàn tổ chức hiện tại';
export const durationText=r=>r.durationHours==null?'Không ghi · mặc định 24 giờ khi cấp':r.durationHours+' giờ';
export function availableActions(r,identity){
 if(!r||!isAdmin(identity))return [];
 const actor=actorIdentity(identity);
 return (ALLOWED[r.status]||[]).filter(a=>!REVIEW_ACTIONS.has(a)||
  (actor&&actor.toLowerCase()!==r.targetUserKey.trim().toLowerCase()));
}
export function stageEvidence(r){
 const steps=[
  {id:'requested',title:'Lập phiếu',actor:r.requesterUserKey,at:r.createdAtUtc},
  {id:'manager',title:'Duyệt quản lý',actor:r.managerApprovedBy,at:r.managerApprovedAtUtc},
  {id:'security',title:'Duyệt bảo mật',actor:r.securityApprovedBy,at:r.securityApprovedAtUtc},
  {id:'grant',title:'Cấp quyền JIT',at:r.provisionedAtUtc}
 ];
 if(r.status==='Rejected')steps.push({id:'terminal',title:'Từ chối',actor:r.rejectedBy,note:r.rejectReason,terminal:true});
 else if(r.status==='AutoRevoked')steps.push({id:'terminal',title:'Thu hồi / hết hạn',at:r.revokedAtUtc,terminal:true});
 else steps.push({id:'terminal',title:'Thu hồi / hết hạn',at:null});
 return steps.map(x=>({...x,recorded:!!(x.at||x.actor||x.terminal)}));
}
export function fingerprint(r){return JSON.stringify([r.id,r.orgId,r.requestNo,r.requesterUserKey,r.targetUserKey,r.roleCode,r.scopeUnitCode??null,r.durationHours??null,r.status,r.createdAtUtc,r.businessReason,r.sodSeverity??null,r.sodConflictSummary??null,r.managerApprovedBy??null,r.managerApprovedAtUtc??null,r.securityApprovedBy??null,r.securityApprovedAtUtc??null,r.provisionedAtUtc??null,r.expiresAtUtc??null,r.revokedAtUtc??null,r.rejectedBy??null,r.rejectReason??null]);}
const actorMatches=(actual,expected)=>!expected||(nonempty(actual)&&actual.trim().toLowerCase()===expected.trim().toLowerCase());
export function validActionReceipt(res,prev,action,org,actor=null){
 return validRow(res,org)&&res.id===prev.id&&res.requestNo===prev.requestNo
  &&res.requesterUserKey===prev.requesterUserKey&&res.targetUserKey===prev.targetUserKey
  &&res.roleCode===prev.roleCode&&(res.scopeUnitCode??null)===(prev.scopeUnitCode??null)
  &&(res.durationHours??null)===(prev.durationHours??null)&&res.businessReason===prev.businessReason&&res.createdAtUtc===prev.createdAtUtc
  &&res.status===NEXT[action]
  &&(action==='MANAGER_APPROVE'?actorMatches(res.managerApprovedBy,actor):action==='SECURITY_APPROVE'?actorMatches(res.securityApprovedBy,actor):action==='REJECT'?actorMatches(res.rejectedBy,actor):true);
}
export const initialForm=()=>({targetUserKey:'',roleCode:'',scopeUnitCode:null,durationHours:24,businessReason:''});
export function validCatalog(v,key){
 if(!Array.isArray(v?.items)||!v.items.every(x=>x&&nonempty(x[key]))||new Set(v.items.map(x=>x[key])).size!==v.items.length)return false;
 if(key==='code')return v.items.every(x=>optionalText(x.name)&&(x.maxJitHours==null||int(x.maxJitHours))&&(x.isActive==null||typeof x.isActive==='boolean'));
 if(key==='unitCode')return v.items.every(x=>optionalText(x.unitName))&&int(v.total)&&v.total>=v.items.length;
 return v.items.every(x=>['fullName','jobTitle','departmentUnitCode','status'].every(k=>optionalText(x[k])))&&int(v.total)&&v.total>=v.items.length;
}
export const maxDuration=role=>role?.maxJitHours>0?Math.min(720,role.maxJitHours):720;
export function createPayload(form,catalog){
 const role=catalog?.roles?.find(r=>r.code===form.roleCode);
 const d=String(form.durationHours).trim(),duration=Number(d);
 if(!catalog?.ready||!catalog.users.some(u=>u.userKey===form.targetUserKey)||!role||
   form.scopeUnitCode===null||!(form.scopeUnitCode===''||catalog.scopes.some(s=>s.unitCode===form.scopeUnitCode))||
   !/^\d+$/.test(d)||!int(duration)||duration<1||duration>maxDuration(role)||!nonempty(form.businessReason))return null;
 return {targetUserKey:form.targetUserKey,roleCode:form.roleCode,scopeUnitCode:form.scopeUnitCode,durationHours:duration,businessReason:form.businessReason.trim()};
}
export function validCreateReceipt(res,payload,org,actor=null){
 const r=res?.request;
 return !!payload&&validRow(r,org)&&r.status==='Requested'&&r.targetUserKey===payload.targetUserKey&&r.roleCode===payload.roleCode.trim().toUpperCase()&&
 (r.scopeUnitCode??'')===payload.scopeUnitCode.trim().toUpperCase()&&r.durationHours===payload.durationHours&&r.businessReason===payload.businessReason&&Array.isArray(res.sodConflicts)&&actorMatches(r.requesterUserKey,actor);
}
