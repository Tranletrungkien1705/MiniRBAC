import React,{useEffect,useId,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {useNavigate} from 'react-router-dom';
import {apiFetch,exportTablePdf,exportTableXlsx} from '../api';
import {useVinaPageExportContext} from '../vinacore-ui';
import {subscribeRbacRealtime,translateSeverity,translateSodSummaryEntry,userOptionLabel} from '../utils/rbacLabels';
import {SCREEN_KEY,STATUS,ACTION_LABEL,validOrg,normOrg,validIdentity,isAdmin,actorIdentity,identitySignature,sameContext,validList,queryKey,stageLabel,stageTone,scopeText,durationText,availableActions,stageEvidence,fingerprint,validActionReceipt,initialForm,validCatalog,maxDuration,createPayload,validCreateReceipt} from './accessRequestModel.mjs';
import './access-requests-workspace.css';

const NO_REPLAY={_vcRefreshRetried:true};
const INITIAL_QUERY={q:'',status:'',page:1,pageSize:15};
const EMPTY_CATALOG={ready:false,roles:[],scopes:[],users:[]};
const BLANK_SCOPE='org';
const fmtDate=v=>v?new Date(/(?:Z|[+-]\d\d:\d\d)$/i.test(v)?v:v+'Z').toLocaleString('vi-VN'):'—';
const atPage=()=>window.location.pathname==='/access-requests';
const isDanger=a=>a==='REVOKE'||a==='REJECT';
const toLookup=(items,key,value)=>Object.assign(Object.create(null),Object.fromEntries(items.map(x=>[x[key],value(x)])));
const staleError='Phạm vi hoặc hồ sơ đã thay đổi. Tải lại trước khi tiếp tục.';
const unknownWrite='Chưa xác định được kết quả thao tác. Kiểm tra lại danh sách trước khi gửi lại.';

function useExport(config){
 const id=useId(),{registerOwner,updateOwnerHandlers,unregisterOwner}=useVinaPageExportContext(),ref=useRef(config);
 ref.current=config;
 const active=!!config,title=config?.title||'';
 // In this route the title and handler must change in the same committed frame as the snapshot.
 useLayoutEffect(()=>{registerOwner(id,active?ref.current:null)},[id,active,title,registerOwner]);
 useLayoutEffect(()=>{updateOwnerHandlers(id,ref.current)});
 useLayoutEffect(()=>()=>unregisterOwner(id),[id,unregisterOwner]);
}
function useCompact(){
 const [small,setSmall]=useState(()=>window.matchMedia('(max-width:900px)').matches);
 useEffect(()=>{const m=window.matchMedia('(max-width:900px)'),f=()=>setSmall(m.matches);
  if(m.addEventListener)m.addEventListener('change',f);else m.addListener(f);
  return()=>m.removeEventListener?m.removeEventListener('change',f):m.removeListener(f);
 },[]);
 return small;
}

function SheetDialog({title,onClose,busy=false,children,kind='review'}){
 const ref=useRef(null),titleId=useId(),close=useRef(onClose),locked=useRef(busy);
 close.current=onClose;locked.current=busy;
 useLayoutEffect(()=>{
  const el=ref.current,opener=document.activeElement;if(!el)return;
  const native=typeof el.showModal==='function';
  if(native)el.showModal();else el.setAttribute('open','');
  el.querySelector('[data-ar-first-focus]')?.focus();
  return ()=>{
   if(native&&el.open)el.close();
   const target=opener?.isConnected&&!opener.disabled&&opener.matches?.('button,input,select,textarea,a[href],[tabindex]')?opener:document.querySelector('#ar-title');
   target?.focus?.({preventScroll:true});
  };
 },[]);
 function key(e){
  if(e.key==='Escape'){e.preventDefault();if(!locked.current)close.current?.();return}
  // Fallback for legacy nonmodal dialog presentation. Native showModal owns focus containment.
  if(e.key==='Tab'&&typeof ref.current?.showModal!=='function'){
   const els=[...ref.current.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href]')];
   if(e.shiftKey&&document.activeElement===els[0]){e.preventDefault();els.at(-1)?.focus()}
   else if(!e.shiftKey&&document.activeElement===els.at(-1)){e.preventDefault();els[0]?.focus()}
  }
 }
 return <dialog ref={ref} className={'ar-dialog ar-dialog-'+kind} aria-labelledby={titleId} onKeyDown={key} onCancel={e=>{e.preventDefault();if(!busy)onClose?.()}}>
  <header className="ar-dialog-head"><h2 id={titleId}>{title}</h2><button type="button" data-ar-first-focus className="ar-icon-button" aria-label="Đóng" disabled={busy} onClick={onClose}>×</button></header>
  <div className="ar-dialog-body">{children}</div>
 </dialog>;
}
function Pill({status}){return <span className="ar-status-pill" data-tone={stageTone(status)}>{stageLabel(status)}</span>}
function Sod({r,rolesMap,compact=false}){
 return r.sodConflictSummary?<div className="ar-sod" data-severity={r.sodSeverity==='CRITICAL'?'critical':'warning'}><strong>{translateSeverity(r.sodSeverity)}</strong>{!compact&&<span>{translateSodSummaryEntry(r.sodConflictSummary,{rolesMap})}</span>}<small>SoD tại lúc lập phiếu</small></div>
  :<div className="ar-sod" data-severity="none"><strong>Không ghi nhận xung đột</strong><small>{compact?'Lúc lập phiếu':'Tại lúc lập phiếu, không phải kết quả kiểm tra quyền hiện tại.'}</small></div>;
}
function Field({label,children}){return <div className="ar-field"><dt>{label}</dt><dd>{children||'—'}</dd></div>}
function IdentityDetails({r,lookups}){
 const {users,roles,scopes}=lookups;
 return <dl className="ar-fields">
  <Field label="Người nhận quyền">{users[r.targetUserKey]||r.targetUserKey}<small>{r.targetUserKey}</small></Field>
  <Field label="Người lập phiếu">{users[r.requesterUserKey]||r.requesterUserKey}<small>{r.requesterUserKey}</small></Field>
  <Field label="Vai trò yêu cầu">{roles[r.roleCode]||r.roleCode}<small>{r.roleCode}</small></Field>
  <Field label="Phạm vi">{scopeText(r,scopes)}{r.scopeUnitCode&&<small>{r.scopeUnitCode}</small>}</Field>
  <Field label="Thời hạn yêu cầu">{durationText(r)}</Field>
  <Field label="Mốc hết hạn ghi nhận">{fmtDate(r.expiresAtUtc)}</Field>
  <Field label="Lý do nghiệp vụ">{r.businessReason}</Field>
 </dl>
}
function Inspector({r,lookups,identity,actionable,onAction,onDetail}){
 if(!r)return <section className="ar-inspector-empty"><svg width="54" height="54" viewBox="0 0 48 48" fill="none" aria-hidden="true"><rect x="8" y="6" width="29" height="36" rx="4" stroke="currentColor" strokeWidth="1.8"/><path d="M15 16h14M15 23h17M15 30h10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/><path d="m30 34 4 4 8-9" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/></svg><h3>Chọn một hồ sơ</h3><p>Xem phạm vi đề nghị, bằng chứng duyệt và các thao tác được phép. Chọn phiếu không thực hiện cấp quyền.</p></section>;
 const actions=availableActions(r,identity);
 return <div className="ar-inspector-content" key={r.id}>
  <header className="ar-inspector-heading"><div><small>Hồ sơ xét quyền</small><h2>{r.requestNo}</h2></div><Pill status={r.status}/></header>
  <IdentityDetails r={r} lookups={lookups}/>
  <section className="ar-evidence"><h3>Diễn tiến đã ghi nhận</h3>
   <ol className="ar-spine">{stageEvidence(r).map(step=><li key={step.id} data-recorded={step.recorded}><i aria-hidden="true"/><div><strong>{step.title}</strong><span>{step.recorded?(step.actor||'')+(step.actor&&step.at?' · ':'')+(step.at?fmtDate(step.at):step.actor?'':'Đã ghi nhận trạng thái'):'Chưa ghi nhận'}</span>{step.note&&<small>{step.note}</small>}</div></li>)}</ol>
   <p>Trạng thái phiếu không xác nhận quyền đang có hiệu lực. Mốc cấp quyền và hết hạn lấy từ hồ sơ.</p>
  </section>
  <Sod r={r} rolesMap={lookups.roleObjects}/>
  <div className="ar-inspector-actions">
   {!isAdmin(identity)&&<p>Phiên này không có vai trò quản trị theo API thao tác. Có thể xem hoặc gửi yêu cầu.</p>}
   {isAdmin(identity)&&!actions.length&&<p>Không có bước hành động khả dụng với trạng thái và danh tính hiện tại.</p>}
   {isAdmin(identity)&&!actorIdentity(identity)&&<p>Chưa xác định chắc chắn UserKey của người duyệt; không tự suy đoán từ tên hiển thị.</p>}
   {!actionable&&<p>Dữ liệu chưa sẵn sàng để thực hiện thao tác.</p>}
   <button type="button" className="ar-secondary" disabled={!actionable} onClick={()=>onDetail(r)}>Mở hồ sơ đầy đủ</button>
   {actions.map(a=><button type="button" className={isDanger(a)?'ar-danger':'ar-primary'} key={a} disabled={!actionable} onClick={()=>onAction(r,a)}>{ACTION_LABEL[a]}</button>)}
  </div>
 </div>;
}
function RequestRows({items,selected,onSelect,actionable,lookups}){
 const buttons=useRef(new Map());
 function key(e,i){let next=e.key==='ArrowDown'?Math.min(items.length-1,i+1):e.key==='ArrowUp'?Math.max(0,i-1):e.key==='Home'?0:e.key==='End'?items.length-1:null;if(next===null)return;e.preventDefault();buttons.current.get(items[next].id)?.focus()}
 return <div className="ar-row-table" role="table" aria-label="Danh sách yêu cầu truy cập"><div className="ar-tr ar-table-head" role="row">
  <span role="columnheader">Phiếu · Thời hạn</span><span role="columnheader">Người nhận · Vai trò</span><span role="columnheader">Trạng thái · SoD</span>
 </div>{items.map((r,i)=><div role="row" key={r.id} className="ar-tr ar-record" data-selected={selected===r.id}>
  <div role="cell"><button className="ar-record-title" ref={node=>node?buttons.current.set(r.id,node):buttons.current.delete(r.id)} type="button" aria-pressed={selected===r.id} disabled={!actionable} onKeyDown={e=>key(e,i)} onClick={()=>onSelect(r.id)}>{r.requestNo}<span aria-hidden="true">›</span></button><small>{durationText(r)}</small>{r.expiresAtUtc&&<small>Hết hạn: {fmtDate(r.expiresAtUtc)}</small>}</div>
  <div role="cell"><strong>{lookups.users[r.targetUserKey]||r.targetUserKey}</strong><small>{r.targetUserKey}</small><span className="ar-role-code">{lookups.roles[r.roleCode]||r.roleCode}</span><small>{scopeText(r,lookups.scopes)}</small><span className="ar-row-reason">{r.businessReason}</span></div>
  <div role="cell"><Pill status={r.status}/><Sod compact r={r} rolesMap={lookups.roleObjects}/></div>
 </div>)}</div>
}
function CreateForm({form,setForm,catalog,canReview,onReview,onClose}){
 const role=catalog.roles.find(x=>x.code===form.roleCode),limit=maxDuration(role);
 const put=(k,v)=>setForm(old=>({...old,[k]:v}));
 return <form className="ar-create-form" onSubmit={e=>{e.preventDefault();onReview()}}>
  <p>Tạo phiếu đề nghị. Chưa cấp quyền khi gửi; các bước duyệt và cấp là thao tác riêng.</p>
  <label>Nhân sự nhận quyền *<select required value={form.targetUserKey} onChange={e=>put('targetUserKey',e.target.value)}><option value="">Chọn nhân sự</option>{catalog.users.map(u=><option key={u.userKey} value={u.userKey}>{userOptionLabel(u)}</option>)}</select>{catalog.totalUsers>catalog.users.length&&<small>Danh mục hiện tại: {catalog.users.length}/{catalog.totalUsers} nhân sự (trang đầu của API).</small>}</label>
  <label>Vai trò yêu cầu *<select required value={form.roleCode} onChange={e=>put('roleCode',e.target.value)}><option value="">Chọn vai trò</option>{catalog.roles.map(r=><option key={r.code} value={r.code}>{r.name||r.code} ({r.code}){r.isActive===false?' · Ngừng hoạt động':''}</option>)}</select></label>
  <label>Phạm vi đơn vị *<select required value={form.scopeUnitCode===null?'':form.scopeUnitCode===''?BLANK_SCOPE:'scope:'+form.scopeUnitCode} onChange={e=>put('scopeUnitCode',e.target.value===''?null:e.target.value===BLANK_SCOPE?'':e.target.value.slice(6))}><option value="">Chọn phạm vi</option><option value={BLANK_SCOPE}>Toàn tổ chức hiện tại</option>{catalog.scopes.map(s=><option key={s.unitCode} value={'scope:'+s.unitCode}>{s.unitName||s.unitCode}</option>)}</select>{catalog.totalScopes>catalog.scopes.length&&<small>Danh mục hiện tại: {catalog.scopes.length}/{catalog.totalScopes} đơn vị (trang đầu của API).</small>}</label>
  <label>Thời hạn JIT (giờ) *<input type="number" required min={1} max={limit} step={1} value={form.durationHours} onChange={e=>put('durationHours',e.target.value)}/><small>Từ 1 đến {limit} giờ{role?.maxJitHours>0?' (giới hạn vai trò / màn hình)':' (giới hạn màn hình)'}</small></label>
  <label className="ar-form-wide">Lý do nghiệp vụ *<textarea required rows={4} value={form.businessReason} onChange={e=>put('businessReason',e.target.value)} placeholder="Nêu rõ công việc hoặc mã ticket cần quyền tạm thời."/></label>
  <div className="ar-review-footer ar-form-wide"><button type="button" className="ar-secondary" onClick={onClose}>Hủy</button><button type="submit" className="ar-primary" disabled={!canReview}>Xem lại yêu cầu</button></div>
 </form>
}

export function AccessRequestsPage({onNotify,orgId,orgName,orgSwitching=false,isOrgSwitching=()=>false,externalWriting=false,isExternalWriting=()=>false,onWriting}){
 const navigate=useNavigate(),org=normOrg(orgId),compact=useCompact(),orgReady=validOrg(org);
 const [query,setQuery]=useState(INITIAL_QUERY),[draft,setDraft]=useState('');
 const [identityState,setIdentity]=useState({org:'',phase:'waiting',value:null}),[identityEpoch,setIdentityEpoch]=useState(0);
 const [catalogState,setCatalog]=useState({org:'',phase:'waiting',value:EMPTY_CATALOG}),[catalogEpoch,setCatalogEpoch]=useState(0);
 const [snapshot,setSnapshot]=useState(null),[epoch,setEpoch]=useState(0),generation=useRef(0),scopeGeneration=useRef(0),mounted=useRef(false);
 const [selected,setSelected]=useState(null),[showCreate,setShowCreate]=useState(false),[form,setForm]=useState(initialForm);
 const [review,setReview]=useState(null),[comment,setComment]=useState(''),[busy,setBusy]=useState(false),[receipt,setReceipt]=useState(null);
 const op=useRef(false),live=useRef(null),previousOrg=useRef(org);
 const key=queryKey(org,query),draftChanged=draft.trim()!==query.q.trim();
 const identity=identityState.org===org&&identityState.phase==='ready'?identityState.value:null;
 const catalog=catalogState.org===org&&catalogState.phase==='ready'?catalogState.value:EMPTY_CATALOG;
 const sameKey=snapshot?.key===key,snap=sameKey?snapshot:null;
 const data=orgReady&&!orgSwitching&&identity?snap?.data:null;
 const phase=!orgReady?'org':orgSwitching?'switching':identityState.phase==='context-error'&&identityState.org===org?'context-error':identityState.phase==='error'&&identityState.org===org?'identity-error':!identity?'identity':snap?.phase||'pending';
 const ready=phase==='ready'&&!!data&&!draftChanged&&!busy&&!externalWriting;
 const row=data?.items.find(r=>r.id===selected)||null;
 const lookups=useMemo(()=>({users:toLookup(catalog.users,'userKey',u=>u.fullName||u.userKey),roles:toLookup(catalog.roles,'code',r=>r.name||r.code),roleObjects:toLookup(catalog.roles,'code',r=>r),scopes:toLookup(catalog.scopes,'unitCode',s=>s.unitName||s.unitCode)}),[catalog]);
 const contextName=typeof orgName==='string'&&orgName.trim()?orgName:org;
 live.current={org,key,query,ready,identity,catalog,snapshot:snap,data,form,phase,contextName};
 function invalidate(reason='scope'){
  generation.current++;if(reason!=='event')scopeGeneration.current++;
  if(live.current)live.current.ready=false;
 }
 function markStale(message){
  invalidate();
  setSnapshot(old=>old?.key===key?{...old,phase:'stale',error:message}:{key,phase:'stale',data:null,error:message});
 }
 useLayoutEffect(()=>{mounted.current=true;return()=>{mounted.current=false;generation.current++;scopeGeneration.current++;if(live.current)live.current.ready=false}},[]);
 useLayoutEffect(()=>{
  if(previousOrg.current!==org){previousOrg.current=org;invalidate();setSnapshot(null);setSelected(null);setReview(null);setShowCreate(false);setForm(initialForm());setReceipt(null)}
  if(orgSwitching){markStale('Đang chuyển tổ chức. Phạm vi trước không dùng để thao tác.');setSelected(null);setReview(null);setShowCreate(false);setForm(initialForm());setReceipt(null);setIdentity(x=>x.phase==='pending'?{org,phase:'error',value:null}:x);setCatalog(x=>x.phase==='pending'?{org,phase:'error',value:EMPTY_CATALOG}:x)}
 },[org,orgSwitching]);

 useEffect(()=>{
  if(!orgReady||!identity||isOrgSwitching())return;
  let current=true;const controller=new AbortController();setCatalog({org,phase:'pending',value:EMPTY_CATALOG});
  const opts={...NO_REPLAY,cache:'no-store',signal:controller.signal};
  Promise.all([apiFetch('/api/roles',opts),apiFetch('/api/v1/scopes?page=1&pageSize=50',opts),apiFetch('/api/v1/users-directory?page=1&pageSize=50',opts)]).then(([r,s,u])=>{
   if(!current||isOrgSwitching())return;
   if(!validCatalog(r,'code')||!validCatalog(s,'unitCode')||!validCatalog(u,'userKey'))throw new Error('Danh mục không đúng định dạng.');
   setCatalog({org,phase:'ready',value:{ready:true,roles:r.items,scopes:s.items,users:u.items,totalScopes:s.total,totalUsers:u.total}});
  }).catch(e=>{if(current&&!isOrgSwitching())setCatalog({org,phase:'error',value:EMPTY_CATALOG,error:e.message})});
  return()=>{current=false;controller.abort()}
 },[org,orgReady,identity,catalogEpoch,isOrgSwitching]);
 useEffect(()=>{
  if(!orgReady||isOrgSwitching())return;
  if(isExternalWriting()){invalidate();setIdentity({org,phase:'error',value:null,error:'Còn thao tác trước chưa kết thúc.'});setSnapshot({key,phase:'stale',data:null,error:'Còn thao tác trước chưa kết thúc. Tải lại sau khi có kết quả.'});return}
  const previous=identityState.org===org&&identityState.phase==='ready'?identityState.value:null;
  const request=++generation.current,controller=new AbortController(),opts={...NO_REPLAY,cache:'no-store',signal:controller.signal};
  scopeGeneration.current++;
  const active=()=>mounted.current&&atPage()&&generation.current===request&&!isOrgSwitching()&&!isExternalWriting();
  if(live.current)live.current.ready=false;
  if(!previous)setIdentity({org,phase:'pending',value:null});
  setSnapshot(old=>({key,phase:'pending',data:old?.key===key&&previous?old.data:null}));
  const qs=new URLSearchParams({q:query.q,status:query.status,page:String(query.page),pageSize:String(query.pageSize)});
  let contextVerified=false;
  (async()=>{
   // Every explicit list GET can expire server-side grants. Verify actual context first, not a cached header or label.
   const [orgReply,whoReply]=await Promise.all([apiFetch('/api/orgs',opts),apiFetch('/api/whoami',opts)]);
   if(!active())return;
   if(normOrg(orgReply?.currentOrgId)!==org||(previous&&!sameContext(org,previous,orgReply,whoReply))){contextBlocked('Chưa tải danh sách: tổ chức hoặc danh tính đã thay đổi. Đồng bộ lại trang.');return}
   if(!validIdentity(whoReply))throw new Error('Không xác minh được danh tính phiên.');
   contextVerified=true;
   if(!previous)setIdentity({org,phase:'ready',value:whoReply});
   if(!active())return;
   const v=await apiFetch('/api/v1/access-requests?'+qs,opts);
   if(!active())return;
   if(!validList(v,org,query))throw new Error('Phản hồi danh sách không khớp phạm vi hoặc phân trang.');
   if(v.page>v.totalPages){const next={...query,page:v.totalPages};invalidate();setSnapshot({key:queryKey(org,next),phase:'pending',data:null});setQuery(next);return}
   setSnapshot({key,phase:'ready',data:v,version:request,at:new Date().toISOString()});
   setSelected(id=>v.items.some(r=>r.id===id)?id:null);
  })().catch(e=>{
   if(!active())return;
   if(!contextVerified&&!previous){setIdentity({org,phase:'error',value:null,error:e.message});setSnapshot(null);return}
   setSnapshot(old=>({key,phase:'error',data:e.status===401||e.status===403?null:old?.key===key?old.data:null,error:e.message}));
  });
  return()=>{if(generation.current===request)generation.current++;controller.abort()}
 },[key,epoch,identityEpoch,orgReady,isOrgSwitching,isExternalWriting]);
 useEffect(()=>{
  if(!orgReady||!identity)return;
  return subscribeRbacRealtime(evt=>{
   if(evt?.orgId&&normOrg(evt.orgId)!==org&&evt.orgId!=='00000000-0000-0000-0000-000000000000')return;
   if(evt?.type&&!evt.type.startsWith('access_request')&&evt.type!=='broadcast')return;
   const c=live.current;if(!c||c.org!==org||isOrgSwitching())return;
   // A list GET expires grants and appends audit logs. A push event only invalidates; never fetch in background.
   invalidate('event');setSnapshot(old=>old?.key===c.key?{...old,phase:'stale',error:'Có thay đổi được báo từ hệ thống. Tải lại để xác minh hồ sơ hiện tại.'}:{key:c.key,phase:'stale',data:null,error:'Có thay đổi. Tải lại danh sách.'});
  });
 },[org,orgReady,identity,isOrgSwitching]);

 function apply(next){
  if(op.current||isExternalWriting()||isOrgSwitching()||!orgReady||!identity)return;
  const nextKey=queryKey(org,next);if(nextKey===live.current?.key)return;
  invalidate();live.current.key=nextKey;live.current.query=next;setSnapshot({key:nextKey,phase:'pending',data:null});setSelected(null);setReview(null);setReceipt(null);setQuery(next);
 }
 function refresh(){
  if(op.current||isExternalWriting()||isOrgSwitching()||!orgReady||!identity||draftChanged)return;
  invalidate();setSnapshot(old=>({key,phase:'pending',data:old?.key===key?old.data:null}));setReceipt(null);setEpoch(x=>x+1);
 }
 function retryIdentity(){invalidate();setSnapshot(null);setSelected(null);setIdentityEpoch(x=>x+1)}
 function changeDraft(v){if(live.current)live.current.ready=false;setDraft(v)}
 function guarded(snapVersion,scopeKey){
  const c=live.current;
  return atPage()&&mounted.current&&!isOrgSwitching()&&!op.current&&!isExternalWriting()&&c?.ready&&c.org===org&&c.key===scopeKey&&c.snapshot?.version===snapVersion;
 }
 function choose(id){if(!guarded(snap?.version,key)||!data.items.some(r=>r.id===id))return;setSelected(id)}
 function openCreate(){
  if(!guarded(snap?.version,key)||!catalog.ready)return;
  setShowCreate(true);
 }
 function openAction(r,action){
  if(!guarded(snap?.version,key)||!availableActions(r,identity).includes(action))return;
  setComment('');setReview({kind:'action',key,version:snap.version,row:r,action,fp:fingerprint(r)});
 }
 function reviewCreate(){
  const payload=createPayload(form,catalog);
  if(!guarded(snap?.version,key)||!payload)return;
  setShowCreate(false);setReview({kind:'create',key,version:snap.version,payload});
 }
 function currentReview(){
  if(!review||!guarded(review.version,review.key))return false;
  const c=live.current;
  if(review.kind==='create')return JSON.stringify(createPayload(c.form,c.catalog))===JSON.stringify(review.payload);
  const r=c.data.items.find(x=>x.id===review.row.id);
  return !!r&&fingerprint(r)===review.fp&&availableActions(r,c.identity).includes(review.action);
 }
 function begin(){if(onWriting&&onWriting(true)===false)return false;op.current=true;if(live.current)live.current.ready=false;setBusy(true);return true}
 function finish(){op.current=false;onWriting?.(false);if(mounted.current)setBusy(false)}
 function sameOperationScope(c){
  const current=live.current;
  return mounted.current&&atPage()&&!isOrgSwitching()&&current?.org===c.org&&current?.key===c.key&&
   identitySignature(current?.identity)===identitySignature(c.identity);
 }
 function guardOperation(c,expectedGeneration,kind='write'){
  if(!sameOperationScope(c)||generation.current!==expectedGeneration){
   const err=new Error(kind==='write'?'Chưa gửi thao tác: hồ sơ hoặc phạm vi vừa thay đổi.':'Phạm vi đã thay đổi; không tải tệp xuất.');err.notSent=true;throw err;
  }
 }
 function contextBlocked(message){
  invalidate();setIdentity({org,phase:'context-error',value:null,error:message});setSnapshot(null);setCatalog({org,phase:'waiting',value:EMPTY_CATALOG});setSelected(null);setReview(null);setShowCreate(false);setForm(initialForm());setReceipt(null);
 }
 async function verifyContext(c,expectedGeneration){
  // Only on explicit confirm/export. Neither endpoint runs JIT expiry; no list re-read or polling.
  let orgReply,whoReply;
  try{[orgReply,whoReply]=await Promise.all([apiFetch('/api/orgs',{...NO_REPLAY,cache:'no-store'}),apiFetch('/api/whoami',{...NO_REPLAY,cache:'no-store'})]);}
  catch(e){const err=new Error('Chưa gửi thao tác: không xác minh được tổ chức hoặc phiên hiện tại.');err.notSent=true;err.contextChanged=e.status===401||e.status===403;throw err;}
  if(!sameContext(c.org,c.identity,orgReply,whoReply)){const err=new Error('Chưa gửi thao tác: tổ chức hoặc danh tính đã thay đổi. Đồng bộ lại trang.');err.notSent=true;err.contextChanged=true;throw err;}
  guardOperation(c,expectedGeneration);
 }
 async function commitReview(){
  if(!currentReview()){onNotify?.(staleError,true);return}
  const intent=review,c=live.current;
  if(!begin()){onNotify?.(staleError,true);return}invalidate();setReceipt(null);const expectedGeneration=generation.current,expectedScope=scopeGeneration.current;
  try{
   await verifyContext(c,expectedGeneration);guardOperation(c,expectedGeneration);
   let result,message;
   if(intent.kind==='create'){
    const response=await apiFetch('/api/v1/access-requests',{...NO_REPLAY,method:'POST',body:JSON.stringify(intent.payload)});
    if(!validCreateReceipt(response,intent.payload,c.org,actorIdentity(c.identity)))throw new Error(unknownWrite);
    result=response.request;message='Đã tạo phiếu '+result.requestNo+'. '+(response.sodConflicts.length?'SoD ghi nhận '+response.sodConflicts.length+' xung đột khi lập phiếu.':'Không ghi nhận xung đột khi lập phiếu.');
   }else{
    const rejectComment=comment.trim()||'Không đạt điều kiện nghiệp vụ';
    const response=await apiFetch('/api/v1/access-requests/'+intent.row.id+'/action',{...NO_REPLAY,method:'POST',body:JSON.stringify({action:intent.action,comment:intent.action==='REJECT'?rejectComment:''})});
    if(!validActionReceipt(response,intent.row,intent.action,c.org,actorIdentity(c.identity)))throw new Error(unknownWrite);
    result=response;message=result.requestNo+' · '+stageLabel(result.status);
   }
   if(!sameOperationScope(c)||scopeGeneration.current!==expectedScope)return;
   setReceipt({ok:true,message,id:result.id,status:result.status,requestNo:result.requestNo});
   setReview(null);setShowCreate(false);setSelected(null);if(intent.kind==='create')setForm(initialForm());markStale('Máy chủ đã xác nhận thao tác. Tải lại để lấy danh sách hiện tại.');onNotify?.(message);
  }catch(e){
   if(!sameOperationScope(c)||scopeGeneration.current!==expectedScope)return;
   const message=e.notSent?e.message:e.status?(e.message||'Máy chủ không chấp nhận thao tác.'):(e.message===unknownWrite?e.message:unknownWrite);
   if(e.contextChanged){contextBlocked(message);onNotify?.(message,true);return}
   setReceipt({ok:false,message});setReview(null);setSelected(null);
   if(e.status===401||e.status===403){invalidate();setSnapshot({key,phase:'error',data:null,error:'Máy chủ từ chối thao tác. Tải lại để xác minh phạm vi hiện tại.'});}
   else markStale('Chưa thể dùng bản trước để thao tác. Tải lại và kiểm tra kết quả.');onNotify?.(message,true);
  }finally{finish()}
 }
 function openDetail(r){if(guarded(snap?.version,key)&&data.items.some(x=>x.id===r.id))navigate('/access-requests/'+r.id)}
 async function exportCurrent(kind,version,scopeKey){
  if(!guarded(version,scopeKey))throw new Error(staleError);
  const c=live.current,rows=c.data.items;
  const prefix='Trang '+c.data.page+'/'+c.data.totalPages+' · Tổng '+c.data.total+' phiếu theo bộ lọc · '+c.contextName+' · '+(c.query.status?stageLabel(c.query.status):'Tất cả trạng thái')+(c.query.q?' · Tìm: '+c.query.q:'');
  const sd=r=>r.sodConflictSummary?translateSeverity(r.sodSeverity)+': '+translateSodSummaryEntry(r.sodConflictSummary,{rolesMap:lookups.roleObjects})+' (lúc lập phiếu)':'Không ghi nhận khi lập phiếu';
  const user=r=>lookups.users[r.targetUserKey]||r.targetUserKey;
  const role=r=>lookups.roles[r.roleCode]||r.roleCode;
  const scope=r=>scopeText(r,lookups.scopes);
  if(!begin())throw new Error(staleError);const expectedGeneration=generation.current,guard=()=>guardOperation(c,expectedGeneration,'export');
  try{
   await verifyContext(c,expectedGeneration);guard();
   if(kind==='xlsx')await exportTableXlsx('Danh sách yêu cầu truy cập JIT · Trang hiện tại','YeuCauJIT',['Mã phiếu','Người nhận quyền','Vai trò','Đơn vị','Thời hạn','Cảnh báo SoD','Trạng thái','Hết hạn','Lý do'],rows.map(r=>[r.requestNo,user(r),role(r),scope(r),durationText(r),sd(r),stageLabel(r.status),fmtDate(r.expiresAtUtc),r.businessReason]),'yeu-cau-truy-cap-jit',prefix,{noReplay:true,guard});
   else await exportTablePdf('DANH SÁCH YÊU CẦU TRUY CẬP JIT · TRANG HIỆN TẠI',prefix,['Mã phiếu','Người nhận quyền','Vai trò / Đơn vị','Thời hạn','Cảnh báo SoD','Trạng thái','Lý do'],rows.map(r=>[r.requestNo,user(r),role(r)+' ('+scope(r)+')',durationText(r),sd(r),stageLabel(r.status),r.businessReason]),true,'yeu-cau-truy-cap-jit',{noReplay:true,guard});
  }catch(e){if(e.contextChanged&&sameOperationScope(c))contextBlocked(e.message);else if(e.notSent&&sameOperationScope(c))markStale(e.message);throw e}finally{finish()}
 }
 const version=snap?.version;
 useExport(ready&&data?{screenKey:SCREEN_KEY,title:'Yêu cầu truy cập JIT · Trang '+data.page+'/'+data.totalPages+' · '+contextName,onExportExcel:()=>exportCurrent('xlsx',version,key),onExportPdf:()=>exportCurrent('pdf',version,key)}:null);
 const loading=phase==='pending'||phase==='identity',allCount=data?.total;
 const statusText=phase==='ready'?(draftChanged?'Từ khóa chưa áp dụng. Bấm Tìm để xem kết quả mới.':'Dữ liệu đã tải · '+fmtDate(snap.at))
  :phase==='org'?'Chưa xác định tổ chức hiện tại.' :phase==='switching'?'Đang chuyển tổ chức; không hiển thị dữ liệu trước.':phase==='context-error'?(identityState.error||'Tổ chức hoặc phiên đã thay đổi. Đồng bộ lại trang.'):phase==='identity-error'?'Không xác minh được danh tính phiên.':phase==='identity'?'Đang xác định danh tính phiên…':phase==='pending'?(data?'Đang tải lại · bản trước chỉ để xem.':'Đang tải danh sách theo bộ lọc…'):snap?.error||'Chưa có bản dữ liệu đã xác minh.';
 const inspector=<Inspector r={row} lookups={lookups} identity={identity} actionable={ready} onAction={openAction} onDetail={openDetail}/>;
 return <section className="ar-workspace" aria-labelledby="ar-title">
  <header className="ar-heading"><div className="ar-brand-icon" aria-hidden="true"><svg width="29" height="29" viewBox="0 0 32 32" fill="none"><path d="M16 3 28 8v8c0 7-6.5 11-12 14C10.5 27 4 23 4 16V8Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"/><path d="m11 16 4 4 7-9" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/></svg></div><div className="ar-heading-text"><span>MiniRBAC · Yêu cầu JIT</span><h1 id="ar-title" tabIndex={-1}>Xét quyền truy cập</h1><p>{orgReady?contextName:'Chưa có tổ chức xác định'}</p></div><div className="ar-heading-actions"><button type="button" className="ar-secondary" disabled={!identity||!orgReady||loading||busy||externalWriting||orgSwitching||draftChanged} onClick={refresh}>Tải lại</button><button type="button" className="ar-primary" disabled={!ready||!catalog.ready} onClick={openCreate}>{form.targetUserKey||form.roleCode||form.businessReason?'Tiếp tục phiếu nháp':'+ Tạo phiếu JIT'}</button></div></header>
  <div className="ar-sheet">
   <form className="ar-tools" onSubmit={e=>{e.preventDefault();apply({...query,q:draft.trim(),page:1})}}>
    <label className="ar-search"><span>Tìm yêu cầu</span><span className="ar-search-box"><input type="search" aria-label="Tìm mã phiếu, nhân sự, vai trò hoặc lý do" value={draft} onChange={e=>changeDraft(e.target.value)} placeholder="Mã phiếu, nhân sự, vai trò…" disabled={busy||externalWriting||orgSwitching||!identity}/><button type="submit" className="ar-secondary" disabled={!identity||busy||externalWriting||orgSwitching||!draftChanged}>Tìm</button></span></label>
    <label><span>Trạng thái phiếu</span><select aria-label="Trạng thái phiếu" value={query.status} onChange={e=>apply({...query,status:e.target.value,page:1})} disabled={busy||externalWriting||orgSwitching||!identity}><option value="">Tất cả trạng thái</option>{STATUS.map(x=><option key={x[0]} value={x[0]}>{x[1]}</option>)}</select></label>
    <div className="ar-total"><strong>{allCount==null?'—':allCount.toLocaleString('vi-VN')}</strong><span>phiếu theo bộ lọc</span></div>
   </form>
   <div className="ar-scope-strip"><span>Phạm vi: <strong>{orgReady?contextName:'—'}</strong></span><span>{identity?(isAdmin(identity)?'Vai quản trị API · xét từng phiếu':'Xem / gửi yêu cầu theo quyền phiên'):'Danh tính chưa xác minh'}</span><span>Danh sách có thể xử lý hết hạn JIT khi tải. Không tự làm mới.</span></div>
   <div className="ar-state" role="status" data-phase={phase}><span>{statusText}{busy||externalWriting?' · Đang xử lý thao tác.':''}</span>{phase==='context-error'&&<button type="button" className="ar-secondary" disabled={busy||externalWriting} onClick={()=>window.location.reload()}>Đồng bộ lại trang</button>}{phase==='identity-error'&&<button type="button" className="ar-secondary" disabled={busy||externalWriting} onClick={retryIdentity}>Kiểm tra lại phiên</button>}{(phase==='stale'||phase==='error')&&<button type="button" className="ar-secondary" disabled={!identity||busy||externalWriting||draftChanged} onClick={refresh}>Tải lại danh sách</button>}</div>
   {receipt&&<div className="ar-receipt" role="status" data-ok={receipt.ok}><strong>{receipt.ok?'Máy chủ xác nhận':'Kiểm tra lại kết quả'}</strong><span>{receipt.message}</span></div>}
   {catalogState.org===org&&catalogState.phase==='error'&&<div className="ar-catalog-error" role="status"><span>Danh mục nhân sự, vai trò hoặc đơn vị chưa xác minh. Tạo phiếu tạm khóa; vẫn hiển thị mã hồ sơ.</span><button type="button" className="ar-secondary" disabled={busy} onClick={()=>setCatalogEpoch(x=>x+1)}>Tải lại danh mục</button></div>}
   <div className="ar-grid">
    <section className="ar-list" aria-label="Hàng đợi yêu cầu">
     <header className="ar-list-head"><div><h2>Hàng đợi xét quyền</h2><p>{data?'Trang '+data.page+' / '+data.totalPages:'Chưa có dữ liệu'}</p></div><label><span>Dòng/trang</span><select aria-label="Số dòng mỗi trang" disabled={!identity||busy||externalWriting||orgSwitching} value={query.pageSize} onChange={e=>apply({...query,pageSize:Number(e.target.value),page:1})}>{[15,25,50].map(n=><option key={n} value={n}>{n}</option>)}</select></label></header>
     {data?.items.length>0?<RequestRows items={data.items} selected={selected} onSelect={choose} actionable={ready} lookups={lookups}/>:data&&phase==='ready'?<div className="ar-list-empty">Không có phiếu phù hợp bộ lọc hiện tại.</div>:loading?<div className="ar-placeholder" aria-hidden="true"><i/><i/><i/><i/></div>:<div className="ar-list-empty">Chưa có danh sách hiện tại đã xác minh.</div>}
     <footer className="ar-pagination"><span>{data?'Trang '+data.page+' / '+data.totalPages:'Trang —'}</span><button type="button" className="ar-secondary" disabled={!ready||query.page<=1} onClick={()=>apply({...query,page:query.page-1})}>Trước</button><button type="button" className="ar-secondary" disabled={!ready||query.page>=data?.totalPages} onClick={()=>apply({...query,page:query.page+1})}>Sau</button></footer>
    </section>
    {!compact&&<aside key={selected??'empty'} className="ar-inspector" aria-label="Xem nhanh hồ sơ">{inspector}</aside>}
   </div>
  </div>
  {compact&&row&&<SheetDialog title="Xem nhanh hồ sơ" kind="inspector" busy={busy} onClose={()=>setSelected(null)}>{inspector}</SheetDialog>}
  {showCreate&&<SheetDialog title="Tạo phiếu yêu cầu JIT" kind="create" onClose={()=>setShowCreate(false)}><CreateForm form={form} setForm={setForm} catalog={catalog} canReview={ready&&!!createPayload(form,catalog)} onReview={reviewCreate} onClose={()=>setShowCreate(false)}/></SheetDialog>}
  {review&&<SheetDialog title={review.kind==='create'?'Xác nhận gửi yêu cầu':'Xác nhận '+ACTION_LABEL[review.action]} busy={busy} onClose={()=>setReview(null)}>
   <p className="ar-confirm-context">Tổ chức: <strong>{contextName}</strong> · Người thao tác: <strong>{actorIdentity(identity)||'Theo phiên xác thực'}</strong></p>
   {review.kind==='create'?<><IdentityDetails r={{...review.payload,requesterUserKey:actorIdentity(identity)||'Theo phiên xác thực'}} lookups={lookups}/><p>SoD sẽ được kiểm tra tại bước lập phiếu. Gửi không đồng nghĩa đã cấp quyền.</p></>:<>
    <div className="ar-confirm-target"><strong>{review.row.requestNo}</strong><Pill status={review.row.status}/></div><IdentityDetails r={review.row} lookups={lookups}/><Sod r={review.row} rolesMap={lookups.roleObjects}/>
    <p>{review.action==='PROVISION'?'Cấp quyền tạm thời theo vai trò, đơn vị và thời hạn của phiếu.':review.action==='REVOKE'?'Gửi lệnh thu hồi quyền JIT gắn với phiếu này.':review.action==='REJECT'?'Đưa phiếu sang trạng thái từ chối.':'Gửi đúng bước duyệt của phiếu này.'} Máy chủ kiểm tra điều kiện và quyền khi thực hiện.</p>
    {review.action==='REJECT'&&<label>Lý do từ chối<textarea rows={3} value={comment} placeholder="Không đạt điều kiện nghiệp vụ" onChange={e=>setComment(e.target.value)} disabled={busy}/><small>{!comment.trim()?'Khi để trống, gửi lý do mặc định: Không đạt điều kiện nghiệp vụ.':''}</small></label>}
   </>}
   {!currentReview()&&!busy&&<p className="ar-confirm-stale" role="status">{staleError}</p>}
   <div className="ar-review-footer"><button type="button" className="ar-secondary" disabled={busy} onClick={()=>{const create=review.kind==='create';setReview(null);if(create&&ready)setShowCreate(true)}}>{review.kind==='create'?'Quay lại':'Hủy'}</button><button type="button" className={review.kind==='action'&&isDanger(review.action)?'ar-danger':'ar-primary'} disabled={busy||!currentReview()} onClick={commitReview}>{busy?'Đang gửi…':review.kind==='create'?'Xác nhận gửi yêu cầu':'Xác nhận '+ACTION_LABEL[review.action].toLowerCase()}</button></div>
  </SheetDialog>}
 </section>;
}
