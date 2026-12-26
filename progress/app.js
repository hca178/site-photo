{
const $=i=>document.getElementById(i);
const el=(t,p={},...k)=>{const e=Object.assign(document.createElement(t),p);e.append(...k);return e};
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const two=n=>String(n).padStart(2,'0');
const day=t=>{const d=new Date(t);return`${d.getFullYear()}-${two(d.getMonth()+1)}-${two(d.getDate())}`};
const hm=t=>{const d=new Date(t);return two(d.getHours())+':'+two(d.getMinutes())};
let db,assets,dl,cfg={sites:{},sep:'-',digits:2},plans=[],pts=[],photos=[],queue=[];
let st={view:'dash',mode:'shoot',plan:null,sel:null};
let cam={x:0,y:0,s:1},fitKey='',shotFor=null,aim=null,shot=null,viewing=null;

// ---------- access: 1 manage, 2 audit, 3 carry out; without accounts the one user may do everything ----------
const team=()=>window.TEAM,lv=()=>team()?team().role:1;
const can={edit:()=>lv()===1,shoot:p=>lv()===1||lv()===3||(lv()===2&&!!p&&pics(p.id)[0]?.status==='back'),send:()=>!!lv(),crew:()=>!!team()&&lv()<3,audit:()=>!!team()&&(lv()===1||lv()===2),audit1:()=>lv()===1||lv()===2,save:()=>!!dl&&can.out(),out:()=>lv()===1||lv()===2,del:x=>lv()<3||!!x.wait||(lv()===3&&x.by===team().uid&&x.status==='pending')};
const mine=q=>!team()||!q.uid||q.uid===team().uid;
const STAT={pending:'待審核',ok:'合格',back:'退回'};
const todo=()=>photos.filter(x=>x.status==='pending'&&get(x.pid)&&!get(x.pid).deleted).sort((a,b)=>a.at-b.at);
// ---------- naming ----------
const planOf=p=>plans.find(x=>x.id===p.plan);
const num=p=>{const l=planOf(p);return l?[cfg.sites[l.site]||l.site,l.floor,String(p.n).padStart(cfg.digits,'0')].join(cfg.sep):''};
const DIR=['圖面上方','右上方','右方','右下方','下方','左下方','左方','左上方'];
const dirTxt=d=>DIR[Math.round(d/45)%8]+'（'+d+' 度）';
const live=()=>pts.filter(p=>!p.deleted&&planOf(p));
const here=()=>live().filter(p=>p.plan===st.plan).sort((a,b)=>a.n-b.n);
const pics=id=>[...queue.filter(mine).map(q=>({...q,wait:true})),...photos].filter((x,i,a)=>x.pid===id&&a.findIndex(y=>y.id===x.id)===i).sort((a,b)=>b.at-a.at);
const src=x=>x.wait?(x.url||(x.url=URL.createObjectURL(queue.find(q=>q.id===x.id).blob))):blob(x.asset);
const thumb=x=>x.wait||!team()?src(x):window.LOCAL.url(x.asset,true);
const blob=id=>window.LOCAL?window.LOCAL.url(id):'/_blob/'+id;
const grab=async id=>{const r=await fetch(window.LOCAL?.file?await window.LOCAL.file(id):blob(id));if(!r.ok)throw 0;return r.blob()};
const get=id=>pts.find(p=>p.id===id);

// ---------- messages ----------
let tt;
function toast(t,undo){const b=$('toast');b.hidden=false;b.firstChild.textContent=t;b.lastChild.hidden=!undo;b.lastChild.onclick=()=>{b.hidden=true;undo()};clearTimeout(tt);tt=setTimeout(()=>b.hidden=true,undo?8000:4000)}
let base='讀取中…';
function msg(){const m=$('msg');m.replaceChildren();
  if(base)m.append(base);else if(got7&&!plans.length&&(st.view==='map'||st.view==='table'))m.append('還沒有平面圖。請到「設定」匯入備份，或新增樓層。');
  const Q=queue.filter(mine);if(Q.length){m.append(`${Q.length} ${Q.every(q=>q.blob)?'張照片':'筆資料'}還沒上傳，暫存在這支手機。`,el('button',{textContent:'立即上傳',onclick:()=>flush(true)}))}
  m.hidden=!m.childNodes.length}
const chain={};
function write(path,op,data){const run=()=>db.doc(path)[op](data);const p=(chain[path]||Promise.resolve()).catch(()=>{}).then(run);chain[path]=p;return p.then(()=>true,e=>{toast('沒有存到，請再試一次。'+(e&&e.code==='quota_exceeded'?'儲存空間已滿。':''));return false})}
function patch(p,d){Object.assign(p,d);return write('points/'+p.id,'update',d)}

// ---------- map ----------
const map=$('map'),img=$('img');
const plan=()=>plans.find(x=>x.id===st.plan);
function clamp(){const l=plan();if(!l)return;const w=l.w*cam.s,h=l.h*cam.s,W=map.clientWidth,H=map.clientHeight;cam.x=Math.min(W*.6,Math.max(W*.4-w,cam.x));cam.y=Math.min(H*.6,Math.max(H*.4-h,cam.y))}
function fit(){const l=plan();if(!l||!map.clientWidth)return;const W=map.clientWidth,H=map.clientHeight-70;cam.s=Math.min(W/l.w,H/l.h);cam.x=(W-l.w*cam.s)/2;cam.y=Math.max(0,(H-l.h*cam.s)/2);place()}
function zoom(k,cx=map.clientWidth/2,cy=map.clientHeight/2){const l=plan();if(!l)return;const min=Math.min(map.clientWidth/l.w,map.clientHeight/l.h)*.6,s=Math.min(3,Math.max(min,cam.s*k));k=s/cam.s;cam.x=cx-(cx-cam.x)*k;cam.y=cy-(cy-cam.y)*k;cam.s=s;place()}
function at(p){const l=plan();return[cam.x+p.x*l.w*cam.s,cam.y+p.y*l.h*cam.s]}
function place(){const l=plan();if(!l)return;clamp();img.style.transform=`translate(${cam.x}px,${cam.y}px) scale(${cam.s})`;
  for(const e of $('pins').children){const p=get(e.dataset.id);if(!p)continue;const[x,y]=at(p);e.style.transform=`translate(${x}px,${y}px)`;e.querySelector('g').setAttribute('transform',`rotate(${p.dir} 50 50)`);e.classList.toggle('up',p.dir>110&&p.dir<250)}
  const p=st.mode==='edit'&&get(st.sel),k=$('knob');k.hidden=!(p&&p.plan===st.plan&&!p.deleted);
  if(!k.hidden){const[x,y]=at(p),a=p.dir*Math.PI/180;k.style.transform=`translate(${x+Math.sin(a)*78}px,${y-Math.cos(a)*78}px)`}}
function pins(){const l=plan();if(!l)return;
  const s=l.asset?blob(l.asset):l.file;if((img.getAttribute('src')||'')!==s){s?img.src=s:img.removeAttribute('src');img.width=l.w;img.height=l.h;img.alt=l.site+l.floor+'平面圖'}
  const today=day(Date.now()),list=here(),box=$('pins'),old=new Map([...box.children].map(e=>[e.dataset.id,e]));
  let done=0;
  for(const p of list){let e=old.get(p.id);old.delete(p.id);
    if(!e){e=el('button',{className:'pin'});e.dataset.id=p.id;e.innerHTML='<svg viewBox="0 0 100 100" aria-hidden="true"><g><path d="M50 50V14" stroke="currentColor" stroke-width="5"/><path d="M50 0L40 18h20z" fill="currentColor"/></g><circle cx="50" cy="50" r="13" fill="currentColor" stroke="var(--bg)" stroke-width="2.5"/><path class="tick" d="M44 50l4.5 4.5L57 46" fill="none" stroke="var(--bg)" stroke-width="3"/></svg><span></span>';box.append(e)}
    const f=pics(p.id)[0],ok=!!f&&day(f.at)===today;done+=ok;
    const bk=!!f&&f.status==='back';e.classList.toggle('done',ok&&!bk);e.classList.toggle('back',bk);e.querySelector('.tick').style.display=ok&&!bk?'':'none';e.classList.toggle('sel',p.id===st.sel);e.querySelector('span').textContent=num(p)+(bk?' 退回':'');
    e.setAttribute('aria-label',`${num(p)} ${p.name}，朝${dirTxt(p.dir)}${bk?'，照片被退回':ok?'，今天已拍':''}`)}
  old.forEach(e=>e.remove());
  $('stat').textContent=list.length?`今天已拍 ${done}／${list.length}`:can.edit()?'點「編輯定位點」，再點圖面新增':'這層還沒有定位點';
  if(fitKey!==l.id){fitKey=l.id;fit()}else place()}

const ptr=new Map();let g=null,moved=false;
const local=e=>{const r=map.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top]};
map.addEventListener('pointerdown',e=>{if(e.target.closest('#zoom,#modes'))return;
  ptr.set(e.pointerId,local(e));if(ptr.size===1){moved=false;const pin=e.target.closest('.pin');
    g={k:e.target.closest('#knob')?'turn':pin&&st.mode==='edit'?'move':'pan',id:pin?pin.dataset.id:st.sel,at:local(e)};
    const p=get(g.id);if(p)g.was={x:p.x,y:p.y,dir:p.dir}}
  else{if(g&&g.was&&g.k!=='pan'){Object.assign(get(g.id),g.was)}g={k:'pinch'};moved=true}});
addEventListener('pointermove',e=>{if(!ptr.has(e.pointerId)||!g)return;const a=ptr.get(e.pointerId),b=local(e);
  if(!moved){if(Math.hypot(b[0]-g.at[0],b[1]-g.at[1])<8)return;moved=true}
  if(g.k==='pinch'&&ptr.size>1){const o=[...ptr].find(([i])=>i!==e.pointerId)[1],d=(p)=>Math.hypot(p[0]-o[0],p[1]-o[1]);const ox=(a[0]+o[0])/2,oy=(a[1]+o[1])/2,nx=(b[0]+o[0])/2,ny=(b[1]+o[1])/2;cam.x+=nx-ox;cam.y+=ny-oy;ptr.set(e.pointerId,b);zoom(d(b)/Math.max(1,d(a)),nx,ny);return}
  ptr.set(e.pointerId,b);const l=plan(),p=get(g.id);
  if(g.k==='pan'){cam.x+=b[0]-a[0];cam.y+=b[1]-a[1]}
  else if(g.k==='move'&&p){p.x=Math.min(1,Math.max(0,p.x+(b[0]-a[0])/(l.w*cam.s)));p.y=Math.min(1,Math.max(0,p.y+(b[1]-a[1])/(l.h*cam.s)))}
  else if(g.k==='turn'&&p){const[x,y]=at(p);p.dir=(Math.round(Math.atan2(b[0]-x,y-b[1])*36/Math.PI)*5+360)%360;fill(p)}
  place()});
function up(e){if(!ptr.delete(e.pointerId)||!g)return;
  if(moved&&(g.k==='move'||g.k==='turn')&&get(g.id)){const p=get(g.id),was=g.was;patch(p,g.k==='move'?{x:p.x,y:p.y}:{dir:p.dir});if(g.k==='move'){st.sel=p.id;draw();toast('已移動 '+num(p),()=>{patch(p,{x:was.x,y:was.y});draw()})}}
  if(ptr.size===0)g=null}
addEventListener('pointerup',up);addEventListener('pointercancel',up);
map.addEventListener('click',e=>{if(e.target.closest('#zoom,#modes,#knob'))return;if(moved&&e.detail){moved=false;return}
  const pin=e.target.closest('.pin');
  if(pin){const p=get(pin.dataset.id);st.sel=p.id;if(st.mode==='shoot'&&can.shoot(p))shoot(p);draw();return}
  if(st.mode==='edit'&&can.edit()&&plan()&&db){const[x,y]=local(e),l=plan(),fx=(x-cam.x)/(l.w*cam.s),fy=(y-cam.y)/(l.h*cam.s);if(fx<0||fy<0||fx>1||fy>1)return;
    const id=uid(),p={plan:l.id,n:Math.max(0,...pts.filter(q=>q.plan===l.id).map(q=>q.n))+1,name:'',x:fx,y:fy,dir:0,item:'',note:'',deleted:false};
    pts.push({id,...p});st.sel=id;draw();write('points/'+id,'set',p).then(ok=>{if(!ok){pts=pts.filter(q=>q.id!==id);draw()}})}
  else{st.sel=null;draw()}});
map.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*.0015),...local(e))},{passive:false});
const mapRO=new ResizeObserver(()=>{if(map.clientWidth)place()});mapRO.observe(map);
$('zi').onclick=()=>zoom(1.5);$('zo').onclick=()=>zoom(1/1.5);$('zf').onclick=fit;
$('mShoot').onclick=()=>{st.mode='shoot';draw()};$('mEdit').onclick=()=>{st.mode='edit';draw()};

// ---------- point panel ----------
function fill(p){for(const[i,k]of[['fName','name'],['fItem','item'],['fNote','note'],['fDir','dir']])if(document.activeElement!==$(i)||i==='fDir')$(i).value=p[k];$('dTxt').textContent=dirTxt(p.dir);$('sWhere').textContent=`${p.name||'尚未命名'}，朝${dirTxt(p.dir)}${p.item?'，'+p.item:''}`}
function sheet(){const p=get(st.sel);$('sheet').hidden=!p||p.deleted||st.view!=='map';if($('sheet').hidden)return;
  $('sNum').textContent=num(p);$('form').hidden=st.mode!=='edit';$('sEdit').hidden=st.mode==='edit'||!can.edit();$('sShoot').hidden=!can.shoot(p);fill(p);
  const f=pics(p.id);$('pics').replaceChildren(...(f.length?f.slice(0,30).map(x=>el('button',{onclick:()=>openPic(x)},el('img',{src:thumb(x),alt:`${num(p)} ${day(x.at)}`,loading:'lazy'}),day(x.at)+(x.wait?' 待上傳':team()?' '+STAT[x.status]:''))):[el('p',{className:'mut',textContent:'這個點還沒有照片。'})]))}
for(const[i,k]of[['fName','name'],['fItem','item'],['fNote','note'],['fDir','dir']]){let t;const save=()=>{clearTimeout(t);const id=$(i).dataset.for,p=get(id);if(!p)return;const v=k==='dir'?+$(i).value:$(i).value.trim();delete $(i).dataset.for;patch(p,{[k]:v}).then(draw)};
  $(i).addEventListener('input',()=>{const p=get(st.sel);if(!p)return;$(i).dataset.for=p.id;p[k]=k==='dir'?+$(i).value:$(i).value;$('dTxt').textContent=dirTxt(p.dir);$('sWhere').textContent=`${p.name||'尚未命名'}，朝${dirTxt(p.dir)}`;place();clearTimeout(t);t=setTimeout(save,700)});
  $(i).addEventListener('change',()=>{if($(i).dataset.for)save()})}
$('sX').onclick=()=>{document.activeElement.blur();st.sel=null;draw()};
$('sEdit').onclick=()=>{st.mode='edit';draw()};
$('sShoot').onclick=()=>shoot(get(st.sel));
$('fDel').onclick=()=>{const p=get(st.sel);patch(p,{deleted:true});st.sel=null;draw();toast('已刪除 '+num(p),()=>{patch(p,{deleted:false});st.sel=p.id;draw()})};

// ---------- camera ----------
function shoot(p){if(!p||!can.shoot(p))return;if(!assets){toast('這裡不能儲存照片，請登入擁有者的帳號。');return}aim=null;shotFor=p.id;if(liveOn())openLive(p);else native()}
function capture(a){if(!assets){toast('這裡不能儲存照片，請登入擁有者的帳號。');a.cancel();return}aim=a;if(liveOn())openLive(null);else native()}
const cancelAim=()=>{const a=aim;aim=null;a?.cancel()};$('cam').addEventListener('cancel',()=>{if($('live').hidden&&!$('review').open)cancelAim()});
const native=()=>{$('cam').value='';$('cam').click()};
const liveOn=()=>{let v=null;try{v=localStorage.getItem('live')}catch{}return v?v==='1':!!window.LOCAL};
async function shrink(f){const b=await createImageBitmap(f,{imageOrientation:'from-image'}),k=Math.min(1,2560/Math.max(b.width,b.height)),c=el('canvas',{width:Math.round(b.width*k),height:Math.round(b.height*k)});c.getContext('2d').drawImage(b,0,0,c.width,c.height);b.close();return new Promise((r,j)=>c.toBlob(x=>x?r(x):j(new Error('blob')),'image/jpeg',.86))}
$('cam').onchange=()=>{const f=$('cam').files[0];if(f){closeLive();got(f)}};
async function got(f){const p=aim?null:get(shotFor);if(!p&&!aim)return;
  try{shot={blob:await shrink(f),...(p?{pid:p.id}:{}),at:Date.now()}}catch{toast('這張照片讀不出來，請重拍。');cancelAim();return}
  $('rNum').textContent=p?`${num(p)} ${p.name}`:aim.title;if($('rNew').src)URL.revokeObjectURL($('rNew').src);$('rNew').src=URL.createObjectURL(shot.blob);
  const o=p?pics(p.id)[0]:aim.old;$('rOldF').hidden=!o;if(o){$('rOld').src=thumb(o);$('rOldF').lastChild.textContent='上次 '+day(o.at)}
  $('rNote').value='';if(!$('review').open)$('review').showModal()}
// live camera with the direction and the last photo on screen
let stream=null,liveN=0;
async function openLive(p){const n=++liveN,v=$('vid'),l=p&&planOf(p),o=p?pics(p.id)[0]:aim.old;$('live').hidden=false;$('mini').hidden=!p;$('lNum').textContent=p?`${num(p)} ${p.name}`:aim.title;$('lDir').textContent=p?'朝'+dirTxt(p.dir):aim.sub;$('lErr').textContent='';$('lGo').disabled=true;
  if(p){const k=300/l.w*(l.w>3000?1.3:1);Object.assign($('mini').style,{backgroundImage:`url("${l.asset?blob(l.asset):l.file}")`,backgroundSize:`${l.w*k}px ${l.h*k}px`,backgroundPosition:`${60-p.x*l.w*k}px ${60-p.y*l.h*k}px`});$('mArrow').setAttribute('transform',`rotate(${p.dir} 50 50)`)}
  $('ghost').hidden=true;$('lGhost').hidden=!o;$('lGhost').setAttribute('aria-pressed','false');if(o)$('ghost').src=src(o);
  try{const m=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:2560},height:{ideal:1440}}});if(n!==liveN){m.getTracks().forEach(t=>t.stop());return}stream=m;v.srcObject=m;await v.play();$('lGo').disabled=false}
  catch{if(n===liveN)$('lErr').textContent='這裡打不開即時鏡頭，請按「手機相機」拍照。'}}
function closeLive(){liveN++;stream?.getTracks().forEach(t=>t.stop());stream=null;$('vid').srcObject=null;$('live').hidden=true}
$('lX').onclick=()=>{closeLive();cancelAim()};$('lCam').onclick=native;
$('lGhost').onclick=()=>{const h=$('ghost').hidden=!$('ghost').hidden;$('lGhost').setAttribute('aria-pressed',!h)};
$('lGo').onclick=()=>{const v=$('vid');if(!v.videoWidth)return;const c=el('canvas',{width:v.videoWidth,height:v.videoHeight});c.getContext('2d').drawImage(v,0,0);c.toBlob(b=>{closeLive();b?got(b):toast('沒有拍成功，請重拍。')},'image/jpeg',.95)};
document.addEventListener('visibilitychange',()=>{if(document.hidden&&stream)closeLive()});
$('rRe').onclick=()=>{if(liveOn()){$('review').close();shot=null;openLive(aim?null:get(shotFor))}else native()};
$('rNo').onclick=()=>{shot=null;$('review').close();cancelAim()};
$('review').addEventListener('cancel',e=>e.preventDefault());
$('rOk').onclick=()=>{const s=shot,note=$('rNote').value.trim();if(!s)return;shot=null;$('review').close();if(aim){const a=aim;aim=null;a.ok(s.blob,note,s.at);return}post({pid:s.pid,at:s.at,note,blob:s.blob})};
async function post(d){const q={id:uid(),...d,...(team()?{uid:team().uid}:{})};queue.push(q);const kept=await idb('put',q);draw();if(!kept)toast('手機無法暫存，上傳完成前請不要關閉頁面。');flush()}
let idbP;function idbOpen(){return idbP||(idbP=new Promise((r,j)=>{const o=indexedDB.open('progress-queue',1);o.onupgradeneeded=()=>o.result.createObjectStore('q',{keyPath:'id'});o.onsuccess=()=>r(o.result);o.onerror=()=>j(o.error)}))}
async function idb(op,v){try{const d=await idbOpen();return await new Promise((r,j)=>{const t=d.transaction('q',op==='getAll'?'readonly':'readwrite'),q=op==='getAll'?t.objectStore('q').getAll():t.objectStore('q')[op](v);t.oncomplete=()=>r(op==='getAll'?q.result:true);t.onerror=t.onabort=()=>j(t.error)})}catch{return op==='getAll'?[]:false}}
let busy=false;
async function flush(say){if(busy||!db||!assets||!can.send())return;busy=true;let n=0,err,no=false;
  for(const q of queue.filter(mine)){try{if(q.blob&&!q.asset){q.asset=(await assets.upload(q.blob,{type:'image/jpeg'})).id;const{url,...k}=q;await idb('put',k)}
      const by=team()?{by:team().uid}:{};if(q.kind==='check'){const row={item:q.item,cp:q.cp,trade:q.trade,stage:q.stage,result:q.result,at:q.at,note:q.note,who:q.who,asset:q.asset||''};await db.doc('checks/'+q.id).set(row);if(!PROG.checks.some(x=>x.id===q.id))PROG.checks.push({id:q.id,...row,...by});queue=queue.filter(x=>x!==q);await idb('delete',q.id);n++;draw();continue}
      const row={pid:q.pid,at:q.at,note:q.note,asset:q.asset};await db.doc('photos/'+q.id).set(row);
      if(!photos.some(x=>x.id===q.id))photos.push({id:q.id,...row,...(team()?{by:team().uid,status:'pending',rnote:''}:{})});queue=queue.filter(x=>x!==q);await idb('delete',q.id);n++;draw()}
    catch(e){err=e;if(team()&&e.code==='invalid_argument'){no=true;continue}break}}
  busy=false;msg();
  if(no&&say!==false)toast('有資料被系統拒絕（權限改了、已有人先補拍，或項目已刪除）。資料留在手機，可以打開後下載或刪除。');else if(err)toast(err.code==='quota_or_state'?'儲存空間已滿，照片先留在手機。':'還沒上傳成功，照片先留在手機。');else if(n)toast(n===1?'已儲存':`${n} 筆資料已上傳`);
  if(!err&&queue.some(mine))flush()}
addEventListener('online',()=>flush());

// ---------- photo viewer ----------
function audit(x){const t=team(),on=!!t&&!x.wait;$('wRev').hidden=!on;$('wAudit').hidden=!on||!can.audit();if(!on)return;
  const r=$('wRev');r.textContent=`拍照：${t.name(x.by)||'不明'}。${STAT[x.status]}${x.rby?`，審核：${t.name(x.rby)||'不明'} ${day(x.rat)}`:''}${x.rnote?`。意見：${x.rnote}`:''}`;r.className=x.status;$('wNote').value=x.rnote||'';$('wErr').textContent='';$('wUndo').hidden=x.status==='pending'}
async function judge(s){const x=viewing,note=$('wNote').value.trim();if(s==='back'&&!note){$('wErr').textContent='退回時請寫下原因，執行人員才知道要怎麼補拍。';$('wNote').focus();return}
  const B=['wOk','wBack','wUndo'].map($);B.forEach(b=>b.disabled=true);
  try{const was=x.status==='pending';await team().review(x.id,s,s==='pending'?'':note);const n=was&&todo()[0];if(n)openPic(n);else{$('view').close();if(was)toast('待審核的照片都看完了。')}draw()}catch(e){$('wErr').textContent=e.code==='unavailable'?'連不上網路，審核還沒存到。':'沒有存到，請重新整理後再試。'}
  B.forEach(b=>b.disabled=false)}
function openPic(x){viewing=x;const p=get(x.pid);$('wNum').textContent=`${num(p)} ${p.name}`;$('wTxt').textContent=`${day(x.at)} ${hm(x.at)}${x.note?'，'+x.note:''}`;$('big').src=src(x);$('big').alt=`${num(p)} ${day(x.at)}`;audit(x);$('wDel').hidden=!can.del(x);$('wSave').hidden=!dl;$('wDel').textContent='刪除照片';if(!$('view').open)$('view').showModal()}
$('wOk').onclick=()=>judge('ok');$('wBack').onclick=()=>judge('back');$('wUndo').onclick=()=>judge('pending');
$('wX').onclick=()=>$('view').close();
async function save(filename,data){try{await dl.save({filename,data})}catch(e){if(e.code!=='declined')toast(e.code==='host_unavailable'?'這個 App 不能存檔，請改用瀏覽器開啟。':'沒有下載成功。')}}
$('wSave').onclick=async()=>{const x=viewing;try{const b=x.wait?queue.find(q=>q.id===x.id).blob:await grab(x.asset);await save(`${num(get(x.pid))}_${day(x.at).replaceAll('-','')}_${hm(x.at).replace(':','')}.jpg`,b)}catch{toast('沒有下載成功。')}};
$('wDel').onclick=async()=>{const b=$('wDel'),x=viewing;if(b.textContent==='刪除照片'){b.textContent='再按一次，永久刪除';return}
  if(x.wait){queue=queue.filter(q=>q.id!==x.id);await idb('delete',x.id)}
  else{if(!await write('photos/'+x.id,'delete'))return;photos=photos.filter(q=>q.id!==x.id);assets&&await assets.delete(x.asset).catch(()=>{})}
  $('view').close();draw()};

// ---------- table ----------
function rows(){const q=$('q').value.trim().toLowerCase(),one=$('scope').value==='one';const fs=$('fStat').value;return live().filter(p=>(!one||p.plan===st.plan)&&(!fs||(fs==='none'?!pics(p.id).length:pics(p.id).some((x,i)=>x.status===fs&&(fs!=='back'||!i))))&&(!q||[num(p),p.name,p.item,p.note].join(' ').toLowerCase().includes(q))).sort((a,b)=>num(a).localeCompare(num(b),'en',{numeric:true}))}
function table(){const L=['編號','樓層','位置','方向','工項','最近拍照','張數',...(team()?['審核']:[]),'備註'];$('heads').replaceChildren(...L.map(t=>el('th',{textContent:t})));$('fStat').hidden=!team();const N=can.audit()?todo().length:0;$('aGo').hidden=!N;$('aGo').textContent=`開始審核（${N} 張）`;const r=rows();
  $('rows').replaceChildren(...r.map(p=>{const l=planOf(p),f=pics(p.id),c=[null,l.site+' '+l.floor,p.name,dirTxt(p.dir),p.item,f[0]?day(f[0].at):'',String(f.length),...(team()?[f[0]?f[0].wait?'待上傳':STAT[f[0].status]:'']:[]),p.note];
    return el('tr',{},...c.map((v,i)=>{const td=el('td',{},i?v:el('button',{textContent:num(p),onclick:()=>{st.plan=p.plan;st.sel=p.id;st.view='map';seen0=null;draw()}}));td.dataset.l=L[i];return td}))}));
  $('none').hidden=!!r.length}
$('aGo').onclick=()=>{const x=todo()[0];if(x)openPic(x)};$('fStat').onchange=table;$('q').oninput=table;$('scope').onchange=table;
const csvOut=(name,rows)=>{const c=v=>{const n=typeof v==='number';v=String(v??'');if(!n&&/^[=+\-@]/.test(v))v="'"+v;return'"'+v.replaceAll('"','""')+'"'};return save(name,'\ufeff'+rows.map(r=>r.map(c).join(',')).join('\r\n'))};
$('csv').onclick=()=>{csvOut(`定位點表格_${day(Date.now()).replaceAll('-','')}.csv`,[['編號','基地','樓層','位置名稱','拍照方向（度）','圖面 X','圖面 Y','工項','最近拍照日期','照片數',...(team()?['審核結果','審核人','審核意見']:[]),'備註'],...rows().map(p=>{const l=planOf(p),f=pics(p.id);return[num(p),l.site,l.floor,p.name,p.dir,p.x.toFixed(3),p.y.toFixed(3),p.item,f[0]?day(f[0].at):'',f.length,...(team()?[f[0]?STAT[f[0].status]||'待上傳':'',f[0]?.rby?team().name(f[0].rby):'',f[0]?.rnote||'']:[]),p.note]})])};

// ---------- settings ----------
async function upImg(f){const b=await createImageBitmap(f),w=b.width,h=b.height;b.close();return{asset:(await assets.upload(f)).id,file:'',w,h}}
let swapId;
function settings(){const S=Object.keys(cfg.sites);
  $('sites').replaceChildren(...S.map((s,i)=>{const n=el('input',{id:'code'+i,value:cfg.sites[s]});n.setAttribute('aria-label',s+'代號');n.onchange=()=>{const v=n.value.trim();if(!v||S.some(o=>o!==s&&cfg.sites[o]===v)){toast('代號不能空白，也不能重複。');n.value=cfg.sites[s];return}cfg={...cfg,sites:{...cfg.sites,[s]:v}};write('settings/main','set',cfg);draw()};return el('div',{className:'site'},el('span',{textContent:s}),n)}));
  $('digits').value=cfg.digits;$('liveS').value=liveOn()?'1':'0';$('bErr').textContent='';$('bOut').hidden=!dl;$('sl').replaceChildren(...S.map(s=>el('option',{value:s})));
  $('nCopy').replaceChildren(el('option',{value:'',textContent:'不複製'}),...plans.map(l=>el('option',{value:l.id,textContent:`${l.site} ${l.floor} 的定位點`})));
  $('plist').replaceChildren(...plans.map(l=>el('div',{className:'site',style:'grid-template-columns:1fr auto'},el('span',{textContent:l.site+' '+l.floor}),el('button',{textContent:'更換底圖',onclick:()=>{swapId=l.id;$('swap').value='';$('swap').click()}}))));$('nErr').textContent=''}
function crew(){const t=team();$('acct').hidden=!t;$('admin').hidden=!can.edit();$('crew').hidden=!can.crew();if(!t)return;$('acctT').textContent=`${t.name(t.uid)}（${t.names[t.role]}）${t.email()}`;
  const L=[...t.people()].sort((a,b)=>(a.role||0)-(b.role||0)||a.name.localeCompare(b.name));
  $('cList').replaceChildren(...L.map((p,i)=>{const s=el('select',{id:'role'+i},el('option',{value:'',textContent:p.role?'停用':'待核准'}),...[1,2,3].filter(n=>n>1||lv()===1||p.role===1).map(n=>el('option',{value:n,textContent:t.names[n]})));s.disabled=lv()===2&&p.role===1;s.value=p.role||'';s.setAttribute('aria-label',p.name+'的權限');
    s.onchange=async()=>{s.disabled=true;try{await t.setRole(p.id,+s.value||null);$('cErr').textContent=`已更新 ${p.name} 的權限。`;if(p.id===t.uid)await t.refresh();crew();draw()}catch(e){$('cErr').textContent=/LAST_ADMIN/.test(e.message||'')?'至少要保留一位第一階管理人員。':'沒有存到，請再試一次。';s.value=p.role||''}s.disabled=false};
    return el('div',{className:'site',style:'grid-template-columns:1fr 150px'},el('span',{},p.name,el('br'),el('small',{textContent:p.email})),s)}))}
$('out').onclick=()=>{if(queue.some(mine)&&$('out').textContent==='登出'){$('out').textContent='還有照片沒上傳，再按一次登出';return}$('out').textContent='登出';$('setd').close();st.sel=null;team().signOut()};
$('vSet').onclick=()=>{if(!db){toast('資料還沒讀到。');return}settings();PROG.settings();$('cErr').textContent='';crew();$('setd').showModal()};$('setX').onclick=()=>$('setd').close();
$('digits').onchange=()=>{cfg={...cfg,digits:+$('digits').value};write('settings/main','set',cfg);draw()};
$('liveS').onchange=()=>{try{localStorage.setItem('live',$('liveS').value)}catch{toast('這支手機不能記住這個設定。')}};
// ---------- backup file (zip, stored without compression) ----------
const crcT=Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xEDB88320^(n>>>1):n>>>1;return n>>>0});
const crc=u=>{let c=~0;for(let i=0;i<u.length;i++)c=crcT[(c^u[i])&255]^(c>>>8);return~c>>>0};
async function zip(files){const parts=[],dir=[];let off=0,dl=0;for(const[name,b]of files){const u=new Uint8Array(await b.arrayBuffer()),nm=new TextEncoder().encode(name),h=new DataView(new ArrayBuffer(26));[[0,20],[2,0x800],[4,0],[6,0],[8,0x21]].forEach(([o,v])=>h.setUint16(o,v,true));h.setUint32(10,crc(u),true);h.setUint32(14,u.length,true);h.setUint32(18,u.length,true);h.setUint16(22,nm.length,true);
    parts.push(new Uint8Array([80,75,3,4]),h.buffer,nm,b);const t=new DataView(new ArrayBuffer(14));t.setUint32(10,off,true);dir.push(new Uint8Array([80,75,1,2,20,0]),h.buffer,t.buffer.slice(0,14),nm);dl+=46+nm.length;off+=30+nm.length+u.length}
  const e=new DataView(new ArrayBuffer(22));e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,dl,true);e.setUint32(16,off,true);return new Blob([...parts,...dir,e.buffer],{type:'application/zip'})}
async function unzip(f){const tail=new DataView(await f.slice(-Math.min(f.size,65557)).arrayBuffer());let i=tail.byteLength-22;while(i>=0&&tail.getUint32(i,true)!==0x06054b50)i--;if(i<0)throw 0;
  const n=tail.getUint16(i+10,true),sz=tail.getUint32(i+12,true),at=tail.getUint32(i+16,true),d=new DataView(await f.slice(at,at+sz).arrayBuffer()),out=new Map();let o=0;
  for(let k=0;k<n;k++){const m=d.getUint16(o+10,true),c=d.getUint32(o+20,true),nl=d.getUint16(o+28,true),x=d.getUint16(o+30,true)+d.getUint16(o+32,true),lo=d.getUint32(o+42,true),name=new TextDecoder().decode(new Uint8Array(d.buffer,o+46,nl));
    out.set(name,async type=>{const h=new DataView(await f.slice(lo,lo+30).arrayBuffer()),s=lo+30+h.getUint16(26,true)+h.getUint16(28,true),b=f.slice(s,s+c);return new Blob([await(m===8?new Response(b.stream().pipeThrough(new DecompressionStream('deflate-raw'))):b).arrayBuffer()],{type})});o+=46+nl+x}
  return out}
$('bOut').onclick=async()=>{const E=t=>$('bErr').textContent=t;if(queue.length)return E('還有資料沒上傳，請先上傳完再備份。');$('bOut').disabled=true;
  try{const files=[['data.json',new Blob([JSON.stringify({app:'site-photo',v:1,settings:cfg,plans,points:pts,photos,items:PROG.items,checks:PROG.checks,prog:PROG.cfg})])]];let i=0,lost=0;
    for(const l of plans){if(l.asset)files.push(['plans/'+l.asset,await grab(l.asset)]);else if(l.file){const q=await fetch(l.file);if(!q.ok)throw 0;files.push(['planfiles/'+l.id,await q.blob()])}}
    const shots=[...photos,...PROG.checks.filter(x=>x.asset)];for(const x of shots){E(`整理照片 ${++i}／${shots.length}`);try{files.push(['photos/'+x.asset+'.jpg',await grab(x.asset)])}catch{lost++}}
    const z=await zip(files);E(lost?`有 ${lost} 張照片讀不到，沒有放進備份。`:'');await save(`施工進度備份_${day(Date.now()).replaceAll('-','')}.zip`,z)}catch{E('沒有備份成功，請再試一次。')}
  $('bOut').disabled=false};
$('bIn').onclick=()=>{$('bFile').value='';$('bFile').click()};
$('bFile').onchange=async()=>{const f=$('bFile').files[0],E=t=>$('bErr').textContent=t;if(!f)return;if(!assets||!db)return E('這裡不能匯入。');$('bIn').disabled=true;
  try{E('讀取備份檔…');const z=await unzip(f),d=JSON.parse(await(await z.get('data.json')()).text());if(d.app!=='site-photo')throw 0;
    const must=async p=>{if(!await p)throw 0},over=$('bOver').value==='1';
    const sites={...d.settings.sites,...cfg.sites};if(over)Object.assign(sites,d.settings.sites);await must(write('settings/main','set',cfg={...(over?d.settings:cfg),sites}));
    for(const{id,...l}of d.plans){if(plans.some(x=>x.id===id)&&!over)continue;if(l.asset){const g=z.get('plans/'+l.asset);if(!g)throw 0;const h=new Uint8Array(await(await g('')).slice(0,1).arrayBuffer())[0];l.asset=(await assets.upload(await g(h===0x89?'image/png':'image/jpeg'))).id}else if(l.file&&!(await fetch(l.file).then(q=>q.ok,()=>false))){const g=z.get('planfiles/'+id);if(!g)throw 0;l.asset=(await assets.upload(await g('image/png'))).id;l.file=''}await must(write('plans/'+id,'set',l))}
    for(const{id,...p}of d.points)if(over||!get(id))await must(write('points/'+id,'set',p));
    const have=new Set(photos.map(x=>x.id)),add=d.photos.filter(x=>!have.has(x.id));let n=0;
    for(const{id,...x}of add){E(`匯入照片 ${n+1}／${add.length}`);const g=z.get('photos/'+x.asset+'.jpg');if(!g)continue;x.asset=(await assets.upload(await g('image/jpeg'))).id;await must(write('photos/'+id,'set',x));n++}
    if(d.prog&&(over||!PROG.cfg?.tpls?.length))await must(write('settings/prog','set',PROG.cfg=d.prog));
    for(const{id,...i}of d.items||[])if(over||!PROG.items.some(x=>x.id===id))await must(write('items/'+id,'set',i));
    const hc=new Set(PROG.checks.map(x=>x.id)),ac=(d.checks||[]).filter(x=>!hc.has(x.id));let m=0;
    for(const{id,...x}of ac){E(`匯入查核紀錄 ${m+1}／${ac.length}`);if(x.asset){const g=z.get('photos/'+x.asset+'.jpg');if(!g)continue;x.asset=(await assets.upload(await g('image/jpeg'))).id}await must(write('checks/'+id,'set',x));m++}
    E(`匯入完成，新增 ${n} 張定點照片${m?`、${m} 筆查核紀錄`:''}。`);draw()}catch{E('沒有匯入成功。請確認選的是這個系統匯出的備份檔；已匯入的部分會保留，可以再試一次。')}
  $('bIn').disabled=false};
$('swap').onchange=async()=>{const f=$('swap').files[0],l=plans.find(x=>x.id===swapId);if(!f||!l||!assets)return;try{const d=await upImg(f);Object.assign(l,d);await write('plans/'+l.id,'update',d);draw();toast('已更換底圖，請檢查定位點的位置。')}catch{toast('底圖沒有換成功。')}};
$('nAdd').onclick=async()=>{const s=$('nSite').value.trim(),fl=$('nFloor').value.trim(),f=$('nFile').files[0],E=t=>$('nErr').textContent=t;
  if(!s||!fl||!f)return E('請填基地和樓層，並選一張圖片。');if(plans.some(l=>l.site===s&&l.floor===fl))return E('這個樓層已經有了，請用「更換底圖」。');if(!assets)return E('這裡不能上傳圖片。');
  $('nAdd').disabled=true;E('上傳中…');
  try{const id=uid(),l={site:s,floor:fl,order:Math.max(0,...plans.map(x=>x.order))+1,...await upImg(f)};
    if(!cfg.sites[s]){const used=Object.values(cfg.sites),c=[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].find(x=>!used.includes(x))||s;cfg={...cfg,sites:{...cfg.sites,[s]:c}};if(!await write('settings/main','set',cfg))throw 0}
    if(!await write('plans/'+id,'set',l))throw 0;if(!plans.some(x=>x.id===id))plans.push({id,...l});
    for(const p of live().filter(p=>p.plan===$('nCopy').value)){const{id:_,...d}=p,n=uid(),v={...d,plan:id};if(!await write('points/'+n,'set',v))throw 0;if(!get(n))pts.push({id:n,...v})}
    st.plan=id;st.view='map';$('nFloor').value='';$('nFile').value='';$('setd').close();draw()}catch{E('沒有新增成功，請再試一次。')}
  $('nAdd').disabled=false};

window.teamChanged=()=>{if(!can.edit())st.mode='shoot';if($('setd').open)crew();if(db)flush();draw()};window.teamOnline=()=>{if(db)flush()};
window.fileReady=id=>{const n=id.replace(/_t$/,'');if(plan()?.asset===id)pins();if(!$('sheet').hidden&&pics(st.sel).some(x=>x.asset===n))sheet();if(PROG.checks.some(x=>x.asset===n))PROG.draw(st.view);if($('zoomD').open&&$('zI').dataset.a===id)$('zI').src=blob(id);if(viewing&&$('view').open&&viewing.asset===id)$('big').src=blob(id)};
window.appBack=()=>{if(!$('live').hidden){$('lX').click();return true}const d=document.querySelector('dialog[open]');if(d){if(d.id==='review')$('rNo').click();else d.close();return true}if(st.sel){st.sel=null;draw();return true}if(st.view!=='dash'){go('dash');return true}return false};
// ---------- what the progress pages use ----------
async function drop(e){if(e.wait){queue=queue.filter(q=>q.id!==e.id);await idb('delete',e.id);return}if(!await write('checks/'+e.id,'delete'))return;PROG.checks=PROG.checks.filter(x=>x.id!==e.id);if(e.asset)await assets?.delete(e.asset).catch(()=>{})}
function zoomPic(e,t){$('zT').textContent=`${t}　${day(e.at)} ${hm(e.at)}`;$('zI').src=src(e);$('zI').alt=t;$('zI').dataset.a=e.asset||'';$('zoomD').showModal()}
$('zX').onclick=()=>$('zoomD').close();
PROG.bind({draw:()=>draw(),go:v=>go(v),toast,write,uid,day,hm,lv,team,can,capture,post,drop,thumb,zoom:zoomPic,csv:csvOut,siteNames:()=>Object.keys(cfg.sites),
  queued:()=>queue.filter(q=>q.kind==='check'&&mine(q)).map(q=>({...q,wait:true,by:q.uid})),
  points:()=>{const L=live(),t=day(Date.now());return{all:L.length,done:L.filter(p=>{const f=pics(p.id)[0];return f&&day(f.at)===t}).length}},
  planFor:i=>plans.find(l=>l.site===i.site&&l.floor===i.floor),openPlan:l=>{st.plan=l.id;st.sel=null;go('map')}});
// ---------- shell ----------
function draw(){plans.sort((a,b)=>a.order-b.order);if(!plan())st.plan=plans[0]?.id??null;
  const V=st.view;for(const[b,v]of[['vDash','dash'],['vProg','prog'],['vMap','map'],['vTab','table']])$(b).setAttribute('aria-pressed',V===v);const N=db?PROG.pending():0;$('vProg').lastChild.hidden=!N;$('vProg').lastChild.textContent=N;$('floors').hidden=V!=='map'&&V!=='table';$('dash').hidden=V!=='dash';$('prog').hidden=V!=='prog';map.hidden=V!=='map';$('table').hidden=V!=='table';
  $('mShoot').setAttribute('aria-pressed',st.mode==='shoot');$('mEdit').setAttribute('aria-pressed',st.mode==='edit');$('mEdit').hidden=!can.edit();$('mShoot').hidden=!can.edit();$('csv').hidden=!dl||!can.out();
  $('floors').replaceChildren(...plans.map(l=>{const b=el('button',{textContent:l.site+' '+l.floor,onclick:()=>{st.plan=l.id;st.sel=null;draw()}});b.setAttribute('aria-pressed',l.id===st.plan);return b}));
  sheet();if(st.view==='map'){pins();if(st.sel!==seen0){seen0=st.sel;reveal()}}else if(st.view==='table')table();if(got7)PROG.draw(st.view);msg()}
let seen0=null,got7=false;
function reveal(){const p=get(st.sel);if(!p||p.plan!==st.plan||$('sheet').hidden)return;const m=map.getBoundingClientRect(),s=$('sheet').getBoundingClientRect(),low=s.width>=m.width-2,H=low?s.top-m.top:m.height,[x,y]=at(p),k=(v,a,b)=>a>b?(a+b)/2:Math.min(b,Math.max(a,v));cam.x+=k(x,70,m.width-120)-x;cam.y+=k(y,105,H-105)-y;place()}
const go=v=>{st.view=v;if(!window.LOCAL)try{history.replaceState(null,'','#'+v)}catch{}draw()};
$('vDash').onclick=()=>go('dash');$('vProg').onclick=()=>go('prog');$('vMap').onclick=()=>go('map');$('vTab').onclick=()=>go('table');
addEventListener('hashchange',()=>{const h=location.hash.slice(1);if(['dash','prog','map','table'].includes(h)){st.view=h;draw()}});
async function start(saved){if(saved?.st)st={...st,...saved.st};const h=location.hash.slice(1);if(['dash','prog','map','table'].includes(h))st.view=h;
  window.claude?.hot?.snapshot?.(()=>({st}));
  queue=await idb('getAll');
  const use=n=>window.claude?.use?window.claude.use(n).catch(()=>null):Promise.resolve(null);
  use('downloads').then(d=>{dl=d;$('csv').hidden=!d||!can.out()});const A=use('assets').then(a=>{assets=a;flush()});
  const late=setTimeout(()=>{base='還讀不到資料，請檢查網路。';msg()},10000);
  db=await use('db');if(!db){clearTimeout(late);base='讀不到資料。請登入 claude.ai 後重新開啟這個頁面。';msg();return}
  const got=new Set(),seen=(k,s)=>{if(!s.metadata.fromCache)got.add(k);if(got.size===7){clearTimeout(late);got7=true;base=''}draw()};
  const bad=()=>{clearTimeout(late);base='資料連線中斷，請重新開啟頁面。';msg()};
  const list=s=>s.docs.map(d=>({id:d.id,...d.data()}));
  db.doc('settings/main').onSnapshot(s=>{if(s.exists)cfg={...cfg,...s.data()};seen('c',s)},bad);
  db.collection('plans').onSnapshot(s=>{plans=list(s);seen('l',s)},bad);
  db.collection('points').onSnapshot(s=>{const drag=g&&g.was&&moved&&get(g.id),typing=['fName','fItem','fNote','fDir'].find(i=>$(i).dataset.for),t=typing&&get($(typing).dataset.for);pts=list(s).map(p=>drag&&p.id===drag.id?drag:t&&p.id===t.id?t:p);seen('p',s)},bad);
  db.collection('photos').orderBy('at','desc').onSnapshot(s=>{photos=list(s);seen('f',s)},bad);
  db.doc('settings/prog').onSnapshot(s=>{if(s.exists)PROG.cfg=s.data();seen('g',s)},bad);
  db.collection('items').onSnapshot(s=>{PROG.items=list(s);seen('i',s)},bad);
  db.collection('checks').onSnapshot(s=>{PROG.checks=list(s);seen('k',s)},bad);
  await A;flush()}
window.claude?.hot?.ready?window.claude.hot.ready(start):start();
}
