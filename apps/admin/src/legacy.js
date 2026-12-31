// Existing "Made By Us – Admin Internal" features (clients, quotation PDF, receipt PDF, settings, backup),
// carried over from the approved artifact with only these changes: tab handling moved to the new router,
// Profile button, quotation client link, and history hooks.
const $=(q,c=document)=>c.querySelector(q),$$=(q,c=document)=>[...c.querySelectorAll(q)];
import { store } from './store.js';
import { supabase } from './supabase.js';
import { calculateDocument, validateDocumentInput } from '../../../shared/documents.js';
import { nextDocumentNumber } from './supabase.js';
import { canRoleUpdateClientField } from './permissions.js';
const LS={get:(k,d)=>{try{const v=JSON.parse(localStorage.getItem(k));return v??d}catch{return d}},set:(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true}catch{return false}}};
const sha=async s=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(b=>b.toString(16).padStart(2,'0')).join('');
const msg=(el,t,k)=>{el.textContent=t;el.className='msg '+(k?'k':'e')};
const today=()=>new Date().toISOString().slice(0,10),addD=(n)=>new Date(Date.now()+n*864e5).toISOString().slice(0,10);
const inr=n=>'₹'+Number(n||0).toLocaleString('en-IN',{maximumFractionDigits:2}),rs=n=>'Rs. '+Number(n||0).toLocaleString('en-IN',{maximumFractionDigits:2});
const num=v=>Math.max(0,parseFloat(v)||0),esc=t=>String(t??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let clients=store.list('clients'),cnt=LS.get('mbu_counters',{qt:1,inv:1}),cfg=store.get('settings',{});
const saveC=()=>store.setLocal('clients',clients);
// ---- auth (client-side only)
const gate=$('#gate'),app=$('#app');let setup=!LS.get('mbu_pw',null);
const recoveryHash=new URLSearchParams(window.location.hash.slice(1)).get('type')==='recovery';
let recoveryMode=recoveryHash||new URLSearchParams(window.location.search).has('code');
function gateUI(){
if(recoveryMode){
$('#gt').textContent='Reset admin password';
$('#gd').textContent='Enter your new password and confirm it.';
$('#gel').hidden=true;
$('#gcl').hidden=false;
$('#gforgot').hidden=true;
$('#gb').textContent='Update password';
$('#gpl').textContent='New password';
$('#gp').autocomplete='new-password';
$('#gp').disabled=false;
$('#gp2').disabled=false;
$('#gb').disabled=false;
return;
}
$('#gforgot').hidden=false;$('#gpl').textContent='Password';$('#gp').autocomplete='current-password';$('#gt').textContent=store.productionAuthRequired?'Supabase configuration required':store.configured?'Sign in with your agency account':setup?'Create admin password':'Sign in';$('#gd').textContent=store.productionAuthRequired?'This production build cannot run without Supabase Auth configuration. Configure the browser-safe URL and anon key, then redeploy.':store.configured?'Use the email and password provisioned by your Super Admin.':setup?'First run: choose a password of at least 8 characters. Stored as a hash in this browser only.':'Enter your admin password.';$('#gel').hidden=!store.configured||store.productionAuthRequired;$('#gcl').hidden=store.configured||!setup;$('#gb').textContent=store.productionAuthRequired?'Unavailable':store.configured?'Sign in':setup?'Create password':'Sign in';$('#gp').disabled=store.productionAuthRequired;$('#gp2').disabled=store.productionAuthRequired;$('#gb').disabled=store.productionAuthRequired;if(store.initError)msg($('#gm'),store.initError.message)}
supabase?.auth?.onAuthStateChange((event)=>{
if(event==='PASSWORD_RECOVERY'){
recoveryMode=true;
setup=false;
gate.hidden=false;
app.hidden=true;
gateUI();
msg($('#gm'),'Enter your new password.',true);
}
});
gateUI();
$('#gf').addEventListener('submit',async e=>{e.preventDefault();const p=$('#gp').value;
if(recoveryMode){
if(p.length<8)return msg($('#gm'),'Use at least 8 characters.');
if(p!==$('#gp2').value)return msg($('#gm'),'Passwords do not match.');
if(!store.configured)return msg($('#gm'),'Supabase Auth is not configured.');
try{
$('#gb').disabled=true;
const {error}=await supabase.auth.updateUser({password:p});
if(error)throw error;
const {error:signOutError}=await supabase.auth.signOut();
if(signOutError)throw signOutError;
recoveryMode=false;
$('#gp').value='';$('#gp2').value='';
sessionStorage.removeItem('mbu_ok');
const cleanUrl=new URL(window.location.href);
cleanUrl.searchParams.delete('code');
cleanUrl.hash='';
window.history.replaceState(null,'',cleanUrl.pathname+cleanUrl.search);
gateUI();
msg($('#gm'),'Password updated. Sign in with your new password.',true);
}catch(error){msg($('#gm'),error.message)}
finally{$('#gb').disabled=false}
return;
}
if(store.productionAuthRequired)return msg($('#gm'),'Supabase configuration is required for production.');
if(store.configured){try{await store.signIn($('#ge').value.trim(),p);sessionStorage.setItem('mbu_ok','1');enter()}catch(er){msg($('#gm'),er.message)}return}
if(setup){if(p.length<8)return msg($('#gm'),'Use at least 8 characters.');if(p!==$('#gp2').value)return msg($('#gm'),'Passwords do not match.');LS.set('mbu_pw',await sha(p));setup=false}
else if(await sha(p)!==LS.get('mbu_pw'))return msg($('#gm'),'Incorrect password.');
sessionStorage.setItem('mbu_ok','1');enter()});
$('#gforgot')?.addEventListener('click',async()=>{
  const email=$('#ge').value.trim();
  if(!store.configured)return msg($('#gm'),'Supabase Auth is not configured.');
  if(!email)return msg($('#gm'),'Enter your admin email first.');
  const button=$('#gforgot');
  button.disabled=true;
  try{
    const {error}=await supabase.auth.resetPasswordForEmail(email,{
      redirectTo:window.location.origin+'/'
    });
    if(error)throw error;
    msg($('#gm'),'Password reset link sent. Check your email.',true);
  }catch(error){msg($('#gm'),error.message)}
  finally{button.disabled=false}
});
function enter(){clients=store.list('clients');cfg=store.get('settings',{});gate.hidden=true;app.hidden=false;init()}
// logout button is created by modules.js (sidebar)

// ---- clients
const TYPES=['Website','School ERP','CRM','AI Voice Agent','WhatsApp Bot','Custom'],AMCS=['Active','30-45 Day Free Support','Expired'];
const FD=[['#','Client'],['name','Client / Business Name'],['contact','Contact Person'],['phone','Phone / WhatsApp'],['type','Project Type','select',TYPES],['source','Lead Source / Referral (who referred)'],
['#','Dates'],['cDate','Contacted Date','date'],['dDate','Demo Date','date'],['hDate','Handover Date','date'],
['#','Payments (₹)'],['total','Total Project Cost (₹)','number'],['adv','Advance Paid (50%)','number'],['demo','Demo Payment (30%)','number'],['fin','Final Payment (20%)','number'],
['#','Credentials & infra vault (stored in this browser only)'],['gmail','Client Gmail'],['registrar','Domain Registrar'],['domExp','Domain Expiry Date','date'],['dbProv','Database Provider'],['dbTier','Database Tier'],['api','Twilio / API Notes','textarea'],
['#','AMC'],['amc','AMC Status','select',AMCS],['renew','AMC Renewal Date','date']];
$('#cfb').innerHTML=FD.map(f=>f[0]=='#'?`<p class="gh">${f[1]}</p>`:`<label class="${f[2]=='textarea'?'full':''}">${f[1]}${f[2]=='select'?`<select id="f-${f[0]}">${f[3].map(o=>`<option>${o}</option>`).join('')}</select>`:f[2]=='textarea'?`<textarea id="f-${f[0]}" rows="2"></textarea>`:`<input id="f-${f[0]}" type="${f[2]||'text'}" ${f[2]=='number'?'min="0" step="any"':''}>`}</label>`).join('');
const bal=c=>num(c.total)-num(c.adv)-num(c.demo)-num(c.fin);
const fo=$('#ft'),fa=$('#fa');fo.innerHTML='<option value="">All types</option>'+TYPES.map(t=>`<option>${t}</option>`).join('');fa.innerHTML='<option value="">All AMC</option>'+AMCS.map(t=>`<option>${t}</option>`).join('');
const CLIENT_COLUMNS={name:'name',contact:'contact_person',phone:'phone',type:'project_type',source:'lead_source',cDate:'contacted_on',dDate:'demo_on',hDate:'handover_on',total:'total_cost',amc:'amc_status',renew:'amc_renewal'};
function renderC(){const canCreate=store.can('create','clients'),canEdit=store.can('edit','clients'),canDelete=store.can('delete','clients');$('#add').hidden=!canCreate;const q=$('#s').value.toLowerCase(),l=clients.filter(c=>(!fo.value||c.type===fo.value)&&(!fa.value||c.amc===fa.value)&&(!q||[c.name,c.contact,c.phone,c.source].join(' ').toLowerCase().includes(q)));
const tot=clients.reduce((a,c)=>a+num(c.total),0),paid=clients.reduce((a,c)=>a+num(c.adv)+num(c.demo)+num(c.fin),0);
$('#sum').innerHTML=`<div class="cd"><small>Clients</small><b>${clients.length}</b></div><div class="cd"><small>Total billed</small><b>${inr(tot)}</b></div><div class="cd"><small>Collected</small><b>${inr(paid)}</b></div><div class="cd"><small>Outstanding</small><b>${inr(tot-paid)}</b></div>`;
$('#ct').innerHTML=`<thead><tr><th>Client</th><th>Contact</th><th>Type</th><th>Total</th><th>Paid</th><th>Balance</th><th>AMC</th><th>Renewal</th><th></th></tr></thead><tbody>${l.length?l.map(c=>`<tr><td><b>${esc(c.name)}</b><br><small style="color:var(--mut)">${esc(c.source?'Ref: '+c.source:'')}</small></td><td>${esc(c.contact)}<br><small style="color:var(--mut)">${esc(c.phone)}</small></td><td><span class="tg">${esc(c.type)}</span></td><td>${inr(c.total)}</td><td>${inr(num(c.adv)+num(c.demo)+num(c.fin))}</td><td><b style="color:${bal(c)>0?'var(--amb)':'var(--em)'}">${inr(bal(c))}</b></td><td><span class="tg ${c.amc=='Active'?'a':c.amc=='Expired'?'x':'f'}">${esc(c.amc)}</span></td><td>${esc(c.renew||'—')}</td><td style="white-space:nowrap"><button class="b o s" data-p="${c.id}">Profile</button>${canEdit?` <button class="b o s" data-e="${c.id}">Edit</button>`:''}${canDelete?` <button class="b o s" data-x="${c.id}">Delete</button>`:''}</td></tr>`).join(''):`<tr><td colspan="9" class="em">${clients.length?'No clients match your search.':'No clients yet.'}</td></tr>`}</tbody>`}
['s','ft','fa'].forEach(i=>$('#'+i).addEventListener('input',renderC));
let editId=null;const liveBal=()=>$('#bal').textContent='Balance due: '+inr(num($('#f-total').value)-num($('#f-adv').value)-num($('#f-demo').value)-num($('#f-fin').value));
['total','adv','demo','fin'].forEach(k=>$('#f-'+k).addEventListener('input',liveBal));
function openC(id){if(id&&!store.can('edit','clients'))return;if(!id&&!store.can('create','clients'))return;editId=id;const c=clients.find(x=>x.id===id)||{type:TYPES[0],amc:AMCS[1],cDate:today()};FD.forEach(f=>{if(f[0]!='#'){const input=$('#f-'+f[0]);input.value=c[f[0]]??'';const column=CLIENT_COLUMNS[f[0]],localPaymentField=['adv','demo','fin'].includes(f[0]);input.disabled=Boolean(store.remote&&(localPaymentField||id&&column&&!canRoleUpdateClientField(store.profile?.role,column)))}});$('#cdt').textContent=id?'Edit client':'Add client';msg($('#cm'),'');liveBal();$('#cdg').showModal()}
$('#add').onclick=()=>openC(null);$('#cx').onclick=()=>$('#cdg').close();
$('#cf').addEventListener('submit',async e=>{e.preventDefault();const o={};FD.forEach(f=>{if(f[0]!='#')o[f[0]]=$('#f-'+f[0]).value.trim()});
if(!o.name){e.stopPropagation();msg($('#cm'),'Client / business name is required.');$('#f-name').focus();return}
try{const current=editId?clients.find(c=>c.id===editId):{};clients=await store.saveConfirmed('clients',{...current,...o,...(editId?{id:editId}:{})});renderC();$('#cdg').close()}catch(error){e.stopPropagation();msg($('#cm'),error.message)}});
$('#cf').addEventListener('click',e=>{});
$('#cf').addEventListener('submit',e=>{},{once:false});
let delId=null;$('#ct').addEventListener('click',e=>{const ed=e.target.dataset.e,dx=e.target.dataset.x;if(ed)openC(ed);if(dx&&store.can('delete','clients')){delId=dx;$('#dn').textContent='This will permanently remove '+clients.find(c=>c.id===dx).name+'.';$('#dd').showModal()}});
$('#dc').onclick=()=>$('#dd').close();$('#dy').onclick=async()=>{try{await store.remove('clients',delId);clients=store.list('clients');renderC();$('#dd').close()}catch(error){msg($('#cm'),error.message)}};
// CSV
const CSVH=['Client / Business Name','Contact Person','Phone / WhatsApp','Project Type','Lead Source / Referral','Contacted Date','Demo Date','Handover Date','Total Project Cost (INR)','Advance Paid (50%)','Demo Payment (30%)','Final Payment (20%)','Balance Due (INR)','Client Gmail','Domain Registrar','Domain Expiry Date','Database Provider','Database Tier','Twilio/API Notes','AMC Status','AMC Renewal Date'];
$('#csv').onclick=()=>{const cell=v=>{v=String(v??'');return /[",\n\r]/.test(v)||/^[=+\-@]/.test(v)?'"'+(/^[=+\-@]/.test(v)?"'":'')+v.replace(/"/g,'""')+'"':v};
const rows=clients.map(c=>[c.name,c.contact,c.phone,c.type,c.source,c.cDate,c.dDate,c.hDate,c.total,c.adv,c.demo,c.fin,bal(c),c.gmail,c.registrar,c.domExp,c.dbProv,c.dbTier,c.api,c.amc,c.renew]);
const blob=new Blob(['\ufeff'+[CSVH,...rows].map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});dl(blob,`MadeByUs_Clients_${today()}.csv`)};
function dl(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),2000)}
// ---- PDF helpers
const NAVY=[15,23,42],BLUE=[37,99,235],EM=[16,185,129],SL=[248,250,252],AMB=[245,158,11];
function logoPNG(){const c=document.createElement('canvas');c.width=220;c.height=180;const x=c.getContext('2d');x.setTransform(2.5,0,0,2.5,-10,0);x.beginPath();x.rect(4,0,88,72);x.clip();x.strokeStyle='#fff';x.lineWidth=8;x.lineJoin='miter';x.stroke(new Path2D('M8 80V-4L29 38 50-4V80'));x.stroke(new Path2D('M50 4H64a15 15 0 0 1 0 30H50M50 34H68a17 17 0 0 1 0 34H50'));return c.toDataURL('image/png')}
function head(d,title,lines){d.setFillColor(...NAVY);d.rect(0,0,210,38,'F');d.setFillColor(...BLUE);d.rect(0,38,210,2.2,'F');d.setFillColor(...EM);d.rect(0,38,48,2.2,'F');d.addImage(logoPNG(),'PNG',14,10,17,14);
d.setTextColor(255);d.setFont('helvetica','bold');d.setFontSize(18);d.text('Made By Us',36,18);d.setFont('helvetica','normal');d.setFontSize(9);d.setTextColor(203,213,225);d.text('Websites & software, made with care.',36,24);
const ct=[cfg.email,cfg.phone].filter(Boolean).join('   |   ');if(ct)d.text(ct,36,29.5);if(cfg.address)d.text(cfg.address,36,34);
d.setTextColor(255);d.setFont('helvetica','bold');d.setFontSize(10);d.text(title,196,13,{align:'right'});d.setFont('helvetica','normal');d.setFontSize(9);lines.forEach((l,i)=>d.text(l,196,20+i*5.5,{align:'right'}))}
function mini(d,id){d.setFillColor(...NAVY);d.rect(0,0,210,16,'F');d.setFillColor(...BLUE);d.rect(0,16,210,1.6,'F');d.addImage(logoPNG(),'PNG',14,3.5,9,7.4);d.setTextColor(255);d.setFont('helvetica','bold');d.setFontSize(11);d.text('Made By Us',26,9.5);d.setFont('helvetica','normal');d.setFontSize(9);d.text(id,196,9.5,{align:'right'})}
function foot(d){const n=d.getNumberOfPages();for(let i=1;i<=n;i++){d.setPage(i);d.setDrawColor(226,232,240);d.line(14,287,196,287);d.setFontSize(8);d.setTextColor(100,116,139);d.setFont('helvetica','normal');d.text('Made By Us · Confidential',14,292);d.text(`Page ${i} of ${n}`,196,292,{align:'right'})}}
const fd=s=>{if(!s)return '-';const [y,m,dd]=s.split('-');return `${dd}-${m}-${y}`};
function box(d,x,y,w,h,title,lines){d.setFillColor(...SL);d.setDrawColor(226,232,240);d.roundedRect(x,y,w,h,2,2,'FD');d.setFillColor(...BLUE);d.rect(x,y,1.4,h,'F');d.setTextColor(...BLUE);d.setFont('helvetica','bold');d.setFontSize(8);d.text(title.toUpperCase(),x+5,y+6);d.setTextColor(...NAVY);d.setFontSize(10);let yy=y+12;lines.filter(Boolean).forEach((l,i)=>{d.setFont('helvetica',i?'normal':'bold');d.text(d.splitTextToSize(String(l),w-10),x+5,yy);yy+=5.2})}
// ---- Quotation
const CL=[['Payment Milestones','50% Advance before development starts, 30% upon Demo approval, and 20% prior to final deployment & handover.'],
['Non-Refundable Advance','Once development begins, the 50% advance payment is strictly non-refundable.'],
['Revisions & Scope','Includes up to 2 rounds of consolidated revisions post-demo. Additional features or structural changes after approval will be billed separately.'],
['Timeline & Content Delay','Delivery timelines begin only after the client provides required content (logo, text, photos, data).'],
['Third-Party Costs (Domain, DB & APIs)','Domain registration, database hosting (beyond free tier), and messaging/voice API charges (e.g., Twilio/WhatsApp) are owned and paid directly by the client.'],
['Intellectual Property & Code Ownership','Operational access and admin setup files are handed over to the client. Source code intellectual property remains with Made By Us unless a separate IP buyout is agreed upon.'],
['Support & AMC','Includes 30–45 days of free bug-fix support post-handover. New feature additions and post-warranty maintenance are covered under an optional Annual Maintenance Contract (AMC).'],
['Support Hours','Monday to Saturday, 10:00 AM – 7:00 PM IST.']];
let items=[{d:'',v:'',quantity:1,unitPrice:''}];const qn=()=>`MBU-QT-${new Date().getFullYear()}-${String(cnt.qt).padStart(3,'0')}`,inn=()=>`MBU-INV-${new Date().getFullYear()}-${String(cnt.inv).padStart(3,'0')}`;
function documentInput(prefix) {
  return { taxRate: $('#'+prefix+'-tax-rate').value, taxMode: $('#'+prefix+'-tax-mode').value, discountType: $('#'+prefix+'-discount-type').value, discountValue: $('#'+prefix+'-discount').value };
}
function renderItems(){$('#q-items').innerHTML=items.map((it,i)=>`<div class="it"><label>Item description<input data-i="${i}" data-k="d" value="${esc(it.d)}"></label><label>Deliverables<input data-i="${i}" data-k="v" value="${esc(it.v)}"></label><label>Quantity<input type="number" min="0" step=".001" data-i="${i}" data-k="quantity" value="${esc(it.quantity)}"></label><label>Unit price (₹)<input type="number" min="0" step=".01" data-i="${i}" data-k="unitPrice" value="${esc(it.unitPrice)}"></label><button class="b o s" type="button" data-r="${i}" aria-label="Remove item ${i+1}" ${items.length<2?'disabled':''}>✕</button></div>`).join('');totals()}
function totals(){const t=calculateDocument({...documentInput('q'),items:items.map(i=>({description:i.d,deliverables:i.v,quantity:i.quantity,unitPrice:i.unitPrice})),paidAmount:$('#q-paid').value});
 $('#t0').textContent=inr(t.subtotal);$('#t-taxable').textContent=inr(t.taxableAmount);$('#t-tax').textContent=inr(t.taxAmount);$('#t-grand').textContent=inr(t.grandTotal);$('#t-paid').textContent=inr(t.paidAmount);$('#t-pending').textContent=inr(t.pendingAmount);$('#t-status').textContent=t.paymentStatus}
$('#q-items').addEventListener('input',e=>{const i=e.target.dataset.i;if(i!=null){items[i][e.target.dataset.k]=e.target.value;totals()}});
$('#q-items').addEventListener('click',e=>{const r=e.target.dataset.r;if(r!=null){items.splice(+r,1);renderItems()}});
$('#q-add').onclick=()=>{items.push({d:'',v:'',quantity:1,unitPrice:''});renderItems()};
['q-tax-rate','q-tax-mode','q-discount-type','q-discount','q-paid'].forEach(id=>$('#'+id).addEventListener('input',totals));
$('#q-cl').innerHTML=CL.map((c,i)=>`<label>${i+1}. ${c[0]}<textarea id="cl${i}" rows="2">${c[1]}</textarea></label>`).join('');
$('#q-go').onclick=async()=>{const m=$('#q-m');if(!window.jspdf)return msg(m,'PDF library failed to load. Check your connection and reload.');
const cn=$('#q-c').value.trim(),its=items.filter(i=>i.d.trim()||num(i.unitPrice));if(!cn)return msg(m,'Client name is required.');if(!its.length||!its.some(i=>num(i.unitPrice)))return msg(m,'Add at least one line item with a unit price.');
const input={...documentInput('q'),items:its.map(i=>({description:i.d,deliverables:i.v,quantity:i.quantity,unitPrice:i.unitPrice}))};try{validateDocumentInput(input)}catch(error){return msg(m,error.message)}
let no=$('#q-no').value.trim();if(!no&&store.remote){try{no=await nextDocumentNumber('QT')}catch(error){return msg(m,`Could not reserve a quotation number: ${error.message}`)}}if(!no)no=qn();const doc=calculateDocument({...input,paidAmount:$('#q-paid').value}),d=new jspdf.jsPDF({unit:'mm',format:'a4'});
head(d,'QUOTATION & SERVICE AGREEMENT',['No: '+no,'Date: '+fd($('#q-d').value),'Valid until: '+fd($('#q-v').value)]);
box(d,14,47,87,32,'Prepared for',[cn,$('#q-b').value,$('#q-p').value&&'Phone: '+$('#q-p').value,$('#q-a').value]);
box(d,109,47,87,32,'Project',[$('#q-t').value||'Project quotation','Timeline: '+($('#q-tl').value||'-')]);
d.autoTable({startY:86,head:[['#','Item / Description','Deliverables','Qty','Unit (Rs.)','Line total']],body:doc.items.map((i,k)=>[k+1,i.description,i.deliverables,i.quantity,i.unitPrice.toLocaleString('en-IN'),i.lineTotal.toLocaleString('en-IN')]),theme:'striped',headStyles:{fillColor:NAVY,textColor:255,fontSize:8},bodyStyles:{fontSize:8,textColor:NAVY},alternateRowStyles:{fillColor:[239,246,255]},columnStyles:{0:{cellWidth:8},3:{halign:'right',cellWidth:13},4:{halign:'right',cellWidth:24},5:{halign:'right',cellWidth:27}},margin:{left:14,right:14}});
let y=d.lastAutoTable.finalY+6;d.setFillColor(...NAVY);d.roundedRect(110,y,86,55,2,2,'F');d.setFillColor(...EM);d.rect(110,y,86,1.6,'F');
[['Subtotal',doc.subtotal],['Discount',doc.discount],['Taxable amount',doc.taxableAmount],['Tax '+doc.taxRate+'%',doc.taxAmount],['Paid',doc.paidAmount],['Pending',doc.pendingAmount]].forEach((r,i)=>{d.setFont('helvetica','normal');d.setFontSize(8);d.setTextColor(203,213,225);d.text(r[0],114,y+7+i*6);d.setTextColor(255);d.text(rs(r[1]),192,y+7+i*6,{align:'right'})});
d.setFont('helvetica','bold');d.setFontSize(10);d.setTextColor(110,231,183);d.text('GRAND TOTAL',114,y+49);d.text(rs(doc.grandTotal),192,y+49,{align:'right'});
box(d,14,y,90,40,'Domain & database',[$('#q-n').value||'-']);y+=48;
if($('#q-n').value.length>150){}
d.addPage();mini(d,'Quotation '+no);y=28;d.setTextColor(...NAVY);d.setFont('helvetica','bold');d.setFontSize(14);d.text('Terms & Service Agreement',14,y);y+=8;
CL.forEach((c,i)=>{const t=d.splitTextToSize($('#cl'+i).value,170);if(y+t.length*4.6+10>262){d.addPage();mini(d,'Quotation '+no);y=28}
d.setFillColor(...BLUE);d.circle(18,y-1.2,3.2,'F');d.setTextColor(255);d.setFontSize(8);d.text(String(i+1),18,y+.2,{align:'center'});d.setTextColor(...NAVY);d.setFont('helvetica','bold');d.setFontSize(10);d.text(c[0],25,y);d.setFont('helvetica','normal');d.setFontSize(9);d.setTextColor(51,65,85);d.text(t,25,y+5);y+=t.length*4.6+10});
if(y>228){d.addPage();mini(d,'Quotation '+no);y=28}y=Math.max(y+6,236);
[[14,'Authorized Signatory — Made By Us'],[109,'Client Signature & Stamp with Date']].forEach(s=>{d.setDrawColor(...BLUE);d.setLineWidth(.4);d.roundedRect(s[0],y,87,30,2,2);d.setDrawColor(148,163,184);d.line(s[0]+6,y+21,s[0]+81,y+21);d.setFontSize(8.5);d.setTextColor(100,116,139);d.text(s[1],s[0]+43.5,y+26,{align:'center'})});
foot(d);d.save(no+'.pdf');window.__mbuHist&&window.__mbuHist('quotations',{no,date:$('#q-d').value,clientId:$('#q-link').value,client:cn,business:$('#q-b').value,title:$('#q-t').value,total:doc.grandTotal,validUntil:$('#q-v').value,items:doc.items,...documentInput('q'),subtotal:doc.subtotal,discount:doc.discount,taxableAmount:doc.taxableAmount,taxAmount:doc.taxAmount,grandTotal:doc.grandTotal,paidAmount:doc.paidAmount,pendingAmount:doc.pendingAmount,paymentStatus:doc.paymentStatus});cnt.qt++;LS.set('mbu_counters',cnt);$('#q-no').value=qn();msg(m,'Downloaded '+no+'.pdf',1)};
// ---- Invoice
function fillClientSel(){const v=$('#i-cl').value;$('#i-cl').innerHTML='<option value="">Manual entry</option>'+clients.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join('');$('#i-cl').value=clients.some(c=>c.id===v)?v:''}
let receiptItems=[{d:'Project services',quantity:1,unitPrice:''}];
function renderReceiptItems(){$('#i-items').innerHTML=receiptItems.map((it,i)=>`<div class="it"><label>Description<input data-ri="${i}" data-rk="d" value="${esc(it.d)}"></label><label>Notes<input data-ri="${i}" data-rk="v" value="${esc(it.v||'')}"></label><label>Quantity<input type="number" min="0" step=".001" data-ri="${i}" data-rk="quantity" value="${esc(it.quantity)}"></label><label>Unit price (₹)<input type="number" min="0" step=".01" data-ri="${i}" data-rk="unitPrice" value="${esc(it.unitPrice)}"></label><button class="b o s" type="button" data-rr="${i}" aria-label="Remove receipt item ${i+1}" ${receiptItems.length<2?'disabled':''}>✕</button></div>`).join('');receiptTotals()}
function receiptTotals(){const doc=calculateDocument({...documentInput('i'),items:receiptItems.map(i=>({description:i.d,deliverables:i.v,quantity:i.quantity,unitPrice:i.unitPrice})),paidAmount:$('#i-amt').value});
 $('#i-subtotal').textContent=inr(doc.subtotal);$('#i-taxable').textContent=inr(doc.taxableAmount);$('#i-tax').textContent=inr(doc.taxAmount);$('#i-grand').textContent=inr(doc.grandTotal);$('#i-paid').textContent=inr(doc.paidAmount);$('#i-pending').textContent=inr(doc.pendingAmount);$('#i-status').textContent=doc.paymentStatus;$('#i-bal').value=doc.pendingAmount;return doc}
$('#i-items').addEventListener('input',e=>{const i=e.target.dataset.ri;if(i!=null){receiptItems[i][e.target.dataset.rk]=e.target.value;receiptTotals()}});
$('#i-items').addEventListener('click',e=>{const i=e.target.dataset.rr;if(i!=null){receiptItems.splice(+i,1);renderReceiptItems()}});
$('#i-add').onclick=()=>{receiptItems.push({d:'',quantity:1,unitPrice:''});renderReceiptItems()};
['i-tax-rate','i-tax-mode','i-discount-type','i-discount','i-amt'].forEach(id=>$('#'+id).addEventListener('input',receiptTotals));
$('#i-cl').addEventListener('change',()=>{const c=clients.find(x=>x.id===$('#i-cl').value);if(!c)return;$('#i-c').value=c.contact||c.name;$('#i-b').value=c.name;$('#i-p').value=c.phone;$('#i-tot').value=c.total;receiptItems=[{d:'Project services',quantity:1,unitPrice:c.total}];renderReceiptItems()}) ;
$('#i-m').addEventListener('change',()=>{const t=num($('#i-tot').value),m=$('#i-m').value;const f=m.startsWith('50')?.5:m.startsWith('30')?.3:m.startsWith('20')?.2:m=='Full Payment'?1:0;if(f&&t)$('#i-amt').value=+(t*f).toFixed(2)});
$('#i-auto').onclick=()=>{const c=clients.find(x=>x.id===$('#i-cl').value),paid=c?num(c.adv)+num(c.demo)+num(c.fin):0;const doc=receiptTotals();$('#i-bal').value=Math.max(0,+((doc.grandTotal-paid-num($('#i-amt').value)).toFixed(2)))};
$('#i-go').onclick=async()=>{const m=$('#i-m2');if(!window.jspdf)return msg(m,'PDF library failed to load. Check your connection and reload.');
const cn=$('#i-c').value.trim()||$('#i-b').value.trim(),doc=receiptTotals(),amt=doc.paidAmount,b=doc.pendingAmount;if(!cn)return msg(m,'Client or business name is required.');if(!amt)return msg(m,'Enter the amount paid now.');if(!doc.items.some(i=>num(i.unitPrice)))return msg(m,'Add at least one receipt line item with a unit price.');
try{validateDocumentInput({...documentInput('i'),items:receiptItems})}catch(error){return msg(m,error.message)}
let no=$('#i-no').value.trim();if(!no&&store.remote){try{no=await nextDocumentNumber('INV')}catch(error){return msg(m,`Could not reserve a receipt number: ${error.message}`)}}if(!no)no=inn();const paid=b<=0,d=new jspdf.jsPDF({unit:'mm',format:'a4'}),mil=$('#i-m').value;
head(d,'INVOICE & PAYMENT RECEIPT',['No: '+no,'Payment date: '+fd($('#i-d').value)]);
d.setFillColor(...(paid?EM:AMB));d.roundedRect(14,46,paid?30:52,9,4.5,4.5,'F');d.setTextColor(255);d.setFont('helvetica','bold');d.setFontSize(10);d.text(paid?'PAID':'PARTIAL PAYMENT',14+(paid?15:26),52,{align:'center'});
box(d,14,62,87,30,'Received from',[cn,$('#i-b').value&&$('#i-b').value!==cn?$('#i-b').value:'',$('#i-p').value&&'Phone: '+$('#i-p').value]);
box(d,109,62,87,30,'Payment details',['Mode: '+$('#i-mo').value,'Transaction ID: '+($('#i-u').value||'-'),'Date: '+fd($('#i-d').value)]);
d.autoTable({startY:100,head:[['Description','Qty','Unit (Rs.)','Amount (Rs.)']],body:doc.items.map(i=>[i.description,i.quantity,i.unitPrice.toLocaleString('en-IN'),i.lineTotal.toLocaleString('en-IN')]),theme:'striped',headStyles:{fillColor:NAVY,textColor:255,fontSize:9},bodyStyles:{fontSize:9.5,textColor:NAVY},columnStyles:{1:{halign:'right',cellWidth:16},2:{halign:'right',cellWidth:30},3:{halign:'right',cellWidth:32}},margin:{left:14,right:14}});
let y=d.lastAutoTable.finalY+8;d.setFillColor(...NAVY);d.roundedRect(110,y,86,48,2,2,'F');d.setFillColor(...(paid?EM:AMB));d.rect(110,y,86,1.6,'F');
[['Subtotal',doc.subtotal],['Discount',doc.discount],['Taxable amount',doc.taxableAmount],['Tax '+doc.taxRate+'%',doc.taxAmount],['Paid now',amt],['Balance due',b]].forEach((r,i)=>{d.setFont('helvetica','normal');d.setFontSize(8);d.setTextColor(203,213,225);d.text(r[0],114,y+7+i*6);d.setTextColor(255);d.text(rs(r[1]),192,y+7+i*6,{align:'right'})});
d.setFont('helvetica','bold');d.setFontSize(10);d.setTextColor(...(paid?[110,231,183]:[252,211,77]));d.text('GRAND TOTAL',114,y+43);d.text(rs(doc.grandTotal),192,y+43,{align:'right'});
d.setFont('helvetica','normal');d.setFontSize(9);d.setTextColor(51,65,85);d.text(d.splitTextToSize(paid?'Thank you. This payment settles the amount due for this milestone/project.':'Thank you. This is a receipt for the amount paid above; the remaining balance is shown in the summary.',90),14,y+8);
y=Math.max(y+50,215);d.setDrawColor(...EM);d.setLineWidth(.9);d.circle(45,y+18,15);d.setLineWidth(.3);d.circle(45,y+18,12.5);d.setTextColor(...EM);d.setFont('helvetica','bold');d.setFontSize(8);d.text('MADE BY US',45,y+16,{align:'center',angle:0});d.setFontSize(7);d.text('RECEIVED',45,y+21,{align:'center'});d.text(fd($('#i-d').value),45,y+25,{align:'center'});
d.setDrawColor(148,163,184);d.setLineWidth(.3);d.line(120,y+22,196,y+22);d.setFont('helvetica','normal');d.setFontSize(8.5);d.setTextColor(100,116,139);d.text('Authorized Signatory — Made By Us',158,y+27,{align:'center'});d.text('Digitally generated receipt',158,y+32,{align:'center'});
foot(d);d.save(no+'.pdf');window.__mbuHist&&window.__mbuHist('receipts',{no,date:$('#i-d').value,clientId:$('#i-cl').value,client:cn,business:$('#i-b').value,milestone:mil,mode:$('#i-mo').value,utr:$('#i-u').value,amount:amt,balance:b,status:doc.paymentStatus,items:doc.items,...documentInput('i'),subtotal:doc.subtotal,discount:doc.discount,taxableAmount:doc.taxableAmount,taxAmount:doc.taxAmount,grandTotal:doc.grandTotal,paidAmount:doc.paidAmount,pendingAmount:doc.pendingAmount,paymentStatus:doc.paymentStatus});cnt.inv++;LS.set('mbu_counters',cnt);$('#i-no').value=inn();
if($('#i-rec').checked&&!store.remote){const c=clients.find(x=>x.id===$('#i-cl').value),k=mil.startsWith('50')?'adv':mil.startsWith('30')?'demo':mil.startsWith('20')?'fin':null;if(c&&k){c[k]=String(num(c[k])+amt);saveC();renderC()}}
msg(m,'Downloaded '+no+'.pdf'+($('#i-rec').checked&&!store.remote?' and updated the local client summary.':''),1)};
// ---- settings
$('#s-save').onclick=async()=>{if(!store.can('edit','settings'))return msg($('#s-m'),'Your role cannot update agency settings.');try{const next={email:$('#s-e').value.trim(),phone:$('#s-p').value.trim(),address:$('#s-a').value.trim(),gstin:$('#s-gstin').value.trim(),taxName:$('#s-tax-name').value.trim()||'GST',taxRate:$('#s-tax-rate').value,taxMode:$('#s-tax-mode').value};await store.set('settings',next);cfg=next;$('#q-tax-rate').value=cfg.taxRate||0;$('#q-tax-mode').value=cfg.taxMode||'exclusive';$('#i-tax-rate').value=cfg.taxRate||0;$('#i-tax-mode').value=cfg.taxMode||'exclusive';totals();receiptTotals();msg($('#s-m'),'Saved.',1)}catch(error){msg($('#s-m'),error.message)}};
$('#bk').onclick=()=>dl(new Blob([JSON.stringify({clients,cnt,cfg},null,2)],{type:'application/json'}),`MadeByUs_Backup_${today()}.json`);
$('#rs').onchange=async e=>{try{if(store.remote)throw new Error('Backup restore is available only in local mode.');const j=JSON.parse(await e.target.files[0].text());if(!Array.isArray(j.clients))throw new Error('That file is not a valid backup.');clients=j.clients;cnt=j.cnt||cnt;cfg=j.cfg||cfg;saveC();LS.set('mbu_counters',cnt);await store.set('settings',cfg);renderC();msg($('#np-m'),'Backup restored.',1)}catch(error){msg($('#np-m'),error.message||'That file is not a valid backup.')}};
$('#npb').onclick=async()=>{const p=$('#np').value;if(p.length<8)return msg($('#np-m'),'Use at least 8 characters.');LS.set('mbu_pw',await sha(p));$('#np').value='';msg($('#np-m'),'Password changed.',1)};
function init(){renderC();renderItems();renderReceiptItems();$('#q-no').value=qn();$('#q-d').value=today();$('#q-v').value=addD(15);$('#i-no').value=inn();$('#i-d').value=today();$('#i-rec').closest('label').hidden=store.remote;const canManageSettings=store.can('edit','settings');$('#s-save').hidden=!canManageSettings;['s-e','s-p','s-a','s-gstin','s-tax-name','s-tax-rate','s-tax-mode'].forEach(id=>$('#'+id).disabled=store.remote&&!canManageSettings);$('#rs').closest('label').hidden=store.remote||!canManageSettings;$('#np').closest('label').hidden=store.remote;$('#npb').hidden=store.remote;$('#s-e').value=cfg.email||'';$('#s-p').value=cfg.phone||'';$('#s-a').value=cfg.address||'';$('#s-gstin').value=cfg.gstin||'';$('#s-tax-name').value=cfg.taxName||'GST';$('#s-tax-rate').value=cfg.taxRate||0;$('#s-tax-mode').value=cfg.taxMode||'exclusive';$('#q-tax-rate').value=cfg.taxRate||0;$('#q-tax-mode').value=cfg.taxMode||'exclusive';$('#i-tax-rate').value=cfg.taxRate||0;$('#i-tax-mode').value=cfg.taxMode||'exclusive';totals();receiptTotals();fillClientSel();window.__mbuInitModules&&window.__mbuInitModules()}


if (!recoveryMode && (
  (store.configured && store.profile) ||
  (!store.configured && sessionStorage.getItem('mbu_ok') === '1')
)) {
  enter();
}








// PASSWORD_EYE_TOGGLE
document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-eye]');
  if (!button) return;

  const input = document.getElementById(button.dataset.eye);
  if (!input) return;

  const show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  button.textContent = show ? '🙈' : '👁';
  button.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
  button.setAttribute('aria-pressed', String(show));
});
