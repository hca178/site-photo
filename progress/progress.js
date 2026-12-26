// Construction progress: items x checkpoints x trades, each photographed by the crew, judged by audit and, where set, confirmed by a third party.
// Nothing here stores a percentage: every figure is worked out from the check records and the planned dates.
{
const $=i=>document.getElementById(i);
const el=(t,p={},...k)=>{const e=Object.assign(document.createElement(t),p);e.append(...k);return e};
let S,allG=false,demo=null,open=null,extra=null,view='matrix',cur=null,site='',editing=null;
const P=window.PROG={items:[],checks:[],cfg:null};
const WORD={none:'未開始',shot:'待稽核',third:'待第三方',back:'退回',done:'完成',part:'進行中'};
const STAGE={shot:'施工拍照',audit:'稽核',third:'第三方'};

// ---------- dates, counted in whole days ----------
const dn=s=>{const[y,m,d]=s.split('-').map(Number);return Date.UTC(y,m-1,d)/864e5};
const ds=n=>new Date(n*864e5).toISOString().slice(0,10);
const md=n=>{const d=new Date(n*864e5);return`${d.getUTCMonth()+1}/${d.getUTCDate()}`};
const today=()=>dn(S.day(Date.now())),dayOf=t=>dn(S.day(t));
const conf=()=>demo?.cfg||P.cfg||{tpls:[],rest:[0],off:[],late:'cal'};
let offSet=new Set();
const rests=n=>(conf().rest||[]).includes((n+4)%7)||offSet.has(n);
const free=n=>{let g=0;while(rests(n)&&g++<400)n++;return n};
const nth=(start,k)=>{let n=free(start);while(--k>0)n=free(n+1);return n};
const gap=(a,b)=>{if(conf().late!=='work')return b-a;let c=0;const s=Math.sign(b-a);for(let n=a;n!==b;){n+=s;if(!rests(n))c+=s}return c};

// ---------- working out where things stand ----------
const key=(i,c,t)=>i+'|'+c+'|'+t;
let index=new Map();
function prepare(){offSet=new Set((conf().off||[]).map(dn));index=new Map();const all=demo?demo.checks:[...S.queued(),...P.checks];const seen=new Set();
  for(const e of all){if(seen.has(e.id))continue;seen.add(e.id);const k=key(e.item,e.cp,e.trade);index.has(k)?index.get(k).push(e):index.set(k,[e])}
  index.forEach(a=>a.sort((x,y)=>x.at-y.at||(x.id<y.id?-1:1)))}
const tplOf=i=>conf().tpls.find(t=>t.id===i.tpl);
const name=i=>`${i.floor} ${i.name}`;
const rank=f=>{const s=String(f).toUpperCase();let m;if(m=s.match(/^B(\d+)/))return-m[1];if(m=s.match(/^R(\d*)/))return 900+(+m[1]||0);if(m=s.match(/(\d+)/))return+m[1];return 800};
const items=()=>(demo?demo.items:P.items).filter(i=>!i.deleted&&tplOf(i)&&(!site||i.site===site)).sort((a,b)=>a.site.localeCompare(b.site)||a.name.localeCompare(b.name)||rank(a.floor)-rank(b.floor)||(a.start<b.start?-1:1));
const planned=(i,c)=>i.dates?.[c.id]?dn(i.dates[c.id]):nth(dn(i.start),c.day);
const pour=i=>nth(dn(i.start),tplOf(i).days);
function unit(i,c,t){const ev=index.get(key(i.id,c.id,t))||[],u={i,c,t,ev,s:'none',plan:planned(i,c),backs:0,shot:null,audit:null,third:null,done:null,why:''};
  for(const e of ev){e.skip=false;
    if(e.stage==='shot'&&u.s!=='done'&&u.s!=='third'){u.s='shot';u.shot=e;u.audit=u.third=null}
    else if(e.stage==='audit'&&u.s==='shot'){u.audit=e;if(e.result==='ok'){if(c.third)u.s='third';else{u.s='done';u.done=dayOf(e.at)}}else{u.s='back';u.backs++;u.why=e.note}}
    else if(e.stage==='third'&&u.s==='third'){u.third=e;if(e.result==='ok'){u.s='done';u.done=dayOf(e.at)}else{u.s='back';u.backs++;u.why=e.note}}
    else e.skip=true}
  u.late=gap(u.plan,u.done??Math.max(today(),u.plan));return u}
const trades=t=>{const have=new Set(t.cps.flatMap(c=>c.trades));return[...new Set([...(t.acts||[]).map(a=>a[0]).filter(x=>have.has(x)),...have])]};
const units=i=>tplOf(i).cps.flatMap(c=>c.trades.map(t=>unit(i,c,t)));
const share=(U,f)=>{const T=[...new Set(U.map(u=>u.t))];return T.length?T.reduce((s,t)=>{const a=U.filter(u=>u.t===t);return s+a.filter(f).length/a.length},0)/T.length:0};
const pc=x=>Math.round(x*100)+'%';
const sum=U=>U.some(u=>u.s==='back')?'back':U.some(u=>u.s==='shot')?'shot':U.some(u=>u.s==='third')?'third':U.every(u=>u.s==='done')?'done':U.some(u=>u.s==='done')?'part':'none';
function look(i){const U=units(i),n=today(),r={i,U,done:share(U,u=>u.s==='done'),wait:share(U,u=>u.s==='shot'||u.s==='third'),due:share(U,u=>u.plan<=n),s:sum(U)};
  if(r.s==='done'){const a=Math.max(...U.map(u=>u.done)),b=Math.max(...U.map(u=>u.plan)),d=gap(b,a);r.late=0;r.txt=d>0?`完成，晚 ${d} 天`:'如期完成'}
  else{r.late=Math.max(0,...U.filter(u=>u.s!=='done').map(u=>u.late));r.txt=r.late?`落後 ${r.late} 天`:r.s==='none'?'未開始':'如期'}
  return r}
const mean=(A,f)=>A.length?A.reduce((s,a)=>s+f(a),0)/A.length:0;
function verdict(u){const n=today();if(u.s==='done')return u.late>0?`晚 ${u.late} 天`:u.late<0?`提早 ${-u.late} 天`:'如期';if(u.late>0)return`落後 ${u.late} 天`;if(u.plan===n)return u.s==='shot'?'今天要判定':'今天到期';return u.s==='none'?'還沒到':'進行中'}
P.pending=()=>{if(!S)return 0;prepare();const a=items().flatMap(units);return S.can.audit1()?a.filter(u=>u.s==='shot'||u.s==='third').length:a.filter(u=>u.s==='back').length};

// ---------- small parts ----------
const tag=(s,t)=>el('span',{className:'tag s-'+s,textContent:t||WORD[s]});
const btn=(t,f,c='')=>el('button',{textContent:t,onclick:f,className:c});
const cell=(t,u)=>{const e=el('td',{},t);e.dataset.l=u;return e};
const legend=(...a)=>el('p',{className:'legend'},...a.map(([s,t])=>el('span',{},el('i',{className:'s-'+s}),t)));
const show=i=>{view='check';cur=i.id;S.go('prog')};
const goItem=i=>btn(name(i),()=>show(i),'link');
const uName=u=>`查核點 ${tplOf(u.i).cps.indexOf(u.c)+1}　${u.c.name}`;
const manySites=()=>new Set((demo?demo.items:P.items).filter(i=>!i.deleted).map(i=>i.site)).size>1;
const full=i=>(manySites()&&!site?i.site+' ':'')+name(i);

// ---------- first page: what needs doing, for the level that is looking ----------
function dash(){const A=items().map(look),box=$('dash'),out=[];const U=A.flatMap(a=>a.U),n=today();
  if(!A.length)return box.replaceChildren(...intro());
  const of=s=>U.filter(u=>u.s===s).sort((a,b)=>a.plan-b.plan),W=of('shot'),B=of('back'),H=of('third');
  const next=A.filter(a=>a.s!=='done').map(a=>({a,d:pour(a.i)})).filter(x=>x.d>=n).sort((a,b)=>a.d-b.d)[0];
  const done=mean(A,a=>a.done),due=mean(A,a=>a.due);
  out.push(el('div',{className:'sum'},el('div',{},el('b',{className:'big',textContent:pc(done)}),el('span',{textContent:`全部完成，照計畫應達 ${pc(due)}`}),bar({done,wait:mean(A,a=>a.wait),due})),
    el('dl',{},...[['等稽核判定',W.length+' 項'],['等第三方確認',H.length+' 項'],['退回待重拍',B.length+' 項'],next?[`下一次${tplOf(next.a.i).last||'完成'}`,`${md(next.d)}　${full(next.a.i)}`]:null].filter(Boolean).flatMap(([a,b])=>[el('dt',{textContent:a}),el('dd',{textContent:b})]))));
  const row=(u,t)=>el('button',{className:'job',onclick:()=>openUnit(u)},tag(u.s),el('span',{},el('b',{textContent:`${full(u.i)}　${u.t}`}),el('span',{textContent:uName(u)}),el('small',{textContent:t})),el('span',{className:u.late>0?'red':'mut',textContent:verdict(u)}));
  const list=(h,L,f)=>{if(L.length)out.push(el('h2',{className:'sec',textContent:`${h}（${L.length}）`}),el('div',{className:'jobs'},...L.slice(0,12).map(u=>row(u,f(u))),...(L.length>12?[el('p',{className:'mut',textContent:`還有 ${L.length-12} 項，請到「進度」查看。`})]:[])))};
  const soon=U.filter(u=>u.s==='none'&&u.plan<=n+3).sort((a,b)=>a.plan-b.plan);
  const lists={back:()=>list('退回，要重拍',B,u=>`原因：${u.why||'沒有填寫'}`),shot:()=>list('等稽核判定',W,u=>`施工 ${md(dayOf(u.shot.at))} 拍照${who(u.shot)}`),third:()=>list('等第三方確認',H,u=>`稽核 ${md(dayOf(u.audit.at))} 合格`),soon:()=>list('三天內要拍，或已經過期',soon,u=>`計畫 ${md(u.plan)}，${u.c.when||''}`)};
  for(const k of S.lv()===3?['back','soon','shot','third']:S.lv()===2?['shot','third','back','soon']:['back','shot','third','soon'])lists[k]();
  if(!B.length&&!W.length&&!H.length&&!soon.length)out.push(el('p',{textContent:'目前沒有要處理的項目。'}));
  const F=(demo?[]:U.flatMap(u=>u.ev.filter(e=>e.asset||e.blob).map(e=>({u,e})))).sort((a,b)=>b.e.at-a.e.at).slice(0,8);
  if(F.length)out.push(el('h2',{className:'sec',textContent:'最近的照片'}),el('div',{className:'strip'},...F.map(({u,e})=>el('button',{onclick:()=>openUnit(u)},el('img',{src:S.thumb(e),alt:`${name(u.i)} ${u.t} ${STAGE[e.stage]}`,loading:'lazy'}),`${name(u.i)} ${u.t}`,el('br'),`${STAGE[e.stage]} ${md(dayOf(e.at))}`))));
  const pt=S.points();if(pt.all)out.push(el('h2',{className:'sec',textContent:'定點拍照'}),el('div',{className:'row'},el('span',{textContent:`今天已拍 ${pt.done}／${pt.all} 個定位點`}),btn('到平面圖拍照',()=>S.go('map'))));
  box.replaceChildren(...banner(),...sites(),...out)}
const who=e=>{const t=S.team();return t&&e.by&&t.name(e.by)?`（${t.name(e.by)}）`:''};
const banner=()=>demo?[el('p',{className:'demo'},'這是示意資料，不會存檔。',btn('結束示意',()=>{demo=null;cur=null;site='';S.draw()}))]:[];
const sites=()=>{const L=[...new Set((demo?demo.items:P.items).filter(i=>!i.deleted).map(i=>i.site))];if(L.length<2)return[];const s=el('select',{ariaLabel:'基地'},el('option',{value:'',textContent:'全部基地'}),...L.map(x=>el('option',{value:x,textContent:x})));s.value=site;s.onchange=()=>{site=s.value;S.draw()};return[s]};
function intro(){const has=conf().tpls.length,E=S.can.edit();return[...sites(),el('h2',{className:'sec',textContent:'還沒有施工項目'}),el('p',{textContent:!has?E?'請先到「設定」匯入備份，或新增一套查核流程。':'管理人員還沒有設定查核流程。':E?'輸入樓層和開始日，系統會照查核流程排出每個查核點的計畫日。':'管理人員新增施工項目後，這裡會列出要拍和要審的項目。'}),el('div',{className:'row'},...(E&&has?[btn('新增施工項目',()=>editItem(),'go')]:[]),...(has?[btn('先看示意畫面',startDemo)]:[]))]}

// ---------- the views ----------
const VIEWS={matrix:'進度矩陣',bars:'完成率',floors:'樓層圖',check:'查核對比',gantt:'甘特圖',curve:'S 曲線'};
const bar=r=>{const b=el('div',{className:'bar'}),p=(c,x,w)=>{const e=el('i',{className:c});e.style.left=x*100+'%';if(w!==undefined)e.style.width=w*100+'%';b.append(e)};p('s-done',0,r.done);p('s-shot',r.done,r.wait);p('due',r.due);b.setAttribute('role','img');b.setAttribute('aria-label',`完成 ${pc(r.done)}，應達 ${pc(r.due)}`);return b};
function matrix(A){const groups=new Map();for(const a of A){const t=a.i.tpl;groups.has(t)?groups.get(t).push(a):groups.set(t,[a])}
  return[...[...groups].flatMap(([id,L])=>{const t=conf().tpls.find(x=>x.id===id),T=trades(t);
    return[...(groups.size>1?[el('h2',{className:'sec',textContent:t.name})]:[]),el('div',{className:'wide'},el('table',{className:'mx'},el('thead',{},el('tr',{},el('th',{rowSpan:2,textContent:'施工項目'}),...T.map(x=>el('th',{colSpan:3,textContent:x})),el('th',{rowSpan:2,textContent:'完成'})),el('tr',{},...T.flatMap(()=>['施工','稽核','第三方'].map(x=>el('th',{textContent:x}))))),
      el('tbody',{},...L.map(a=>el('tr',{},el('th',{},btn(a.i.floor,()=>show(a.i),'link'),el('small',{textContent:(manySites()&&!site?a.i.site+' ':'')+a.i.name})),...T.flatMap(x=>{const U=a.U.filter(u=>u.t===x),H=U.filter(u=>u.c.third),k=(L,f)=>L.filter(f).length;
        const sh=k(U,u=>u.s!=='none'&&u.s!=='back'),au=k(U,u=>u.s==='done'||u.s==='third'),th=k(H,u=>u.s==='done');
        const c=(n,m,s,l)=>{const b=el('button',{className:'s-'+s,textContent:m?`${n}/${m}`:'—',onclick:()=>show(a.i)});b.setAttribute('aria-label',`${name(a.i)} ${x} ${l} ${n}/${m}`);return el('td',{},b)},f=(n,m)=>!m||!n?'none':n===m?'done':'part';
        return[c(sh,U.length,U.some(u=>u.s==='back')?'back':f(sh,U.length),'施工已拍'),c(au,U.length,U.some(u=>u.s==='shot')?'shot':f(au,U.length),'稽核合格'),c(th,H.length,H.some(u=>u.s==='third')?'third':f(th,H.length),'第三方確認')]}),
        el('td',{},el('b',{textContent:pc(a.done)}),el('small',{className:a.late?'red':'mut',textContent:a.txt})))))))]}),
    legend(['done','全部通過'],['part','部分通過'],['shot','等稽核'],['third','等第三方'],['back','有退回，要重拍'],['none','未開始']),el('p',{className:'mut',textContent:'數字是通過的查核點數／全部。點任一格看該項目的查核點和照片。'})]}
const bars=A=>[...A.map(a=>el('div',{className:'brow'},goItem(a.i),bar(a),el('span',{},el('b',{textContent:pc(a.done)}),`　應達 ${pc(a.due)}　`,el('span',{className:a.late?'red':'mut',textContent:a.txt})))),el('div',{className:'brow all'},el('b',{textContent:'全部'}),bar({done:mean(A,a=>a.done),wait:mean(A,a=>a.wait),due:mean(A,a=>a.due)}),el('span',{},el('b',{textContent:pc(mean(A,a=>a.done))}),`　應達 ${pc(mean(A,a=>a.due))}`)),
  legend(['done','已合格'],['shot','已拍，等判定']),el('p',{className:'mut',textContent:'直線是照計畫日今天應該做到的位置。只有合格的查核點才算完成。'})];
function floors(A){const G=new Map();for(const a of A){const k=a.i.site+'　'+a.i.name;G.has(k)?G.get(k).push(a):G.set(k,[a])}
  return[...[...G].flatMap(([k,L])=>{const T=[...new Set(L.flatMap(a=>trades(tplOf(a.i))))];return[el('h2',{className:'sec',textContent:k}),el('div',{className:'tower'},...[...L].reverse().map(a=>{const r=el('div',{className:'lv'},btn(a.i.floor,()=>show(a.i),'link'),...T.map(t=>{const U=a.U.filter(u=>u.t===t),s=U.length?sum(U):'none';return el('button',{className:'s-'+s,onclick:()=>show(a.i)},el('span',{textContent:t}),el('b',{textContent:U.length?WORD[s]:'—'}))}),el('b',{textContent:pc(a.done)}));r.style.gridTemplateColumns=`52px repeat(${T.length},1fr) 48px`;return r}))]})]}
function check(A){const a=A.find(x=>x.i.id===cur)||A.find(x=>x.s!=='done'&&x.s!=='none')||A[0];cur=a.i.id;const pick=el('select',{ariaLabel:'施工項目'},...A.map(x=>el('option',{value:x.i.id,textContent:full(x.i)})));pick.value=cur;pick.onchange=()=>{cur=pick.value;S.draw()};
  const L=['查核點','工種','計畫日','施工拍照','稽核','第三方','結果'],j=(e,ok)=>!e?'':`${md(dayOf(e.at))} ${e.result==='back'?'退回':ok}`;
  const l=S.planFor(a.i);
  return[el('div',{className:'row'},pick,...(S.can.edit()&&!demo?[btn('修改項目',()=>editItem(a.i))]:[]),...(l&&!demo?[btn('看這層平面圖',()=>S.openPlan(l))]:[])),
    el('p',{},`${ds(free(dn(a.i.start)))} 開始，${ds(pour(a.i))} ${tplOf(a.i).last||'完成'}。完成 ${pc(a.done)}，應達 ${pc(a.due)}，`,el('b',{className:a.late?'red':'',textContent:a.txt}),'。'),
    el('table',{className:'stack chk'},el('thead',{},el('tr',{},...L.map(x=>el('th',{textContent:x})))),el('tbody',{},...a.U.map(u=>{const r=el('tr',{},cell(btn(uName(u),()=>openUnit(u),'link'),L[0]),cell(u.t,L[1]),cell(md(u.plan),L[2]),cell(u.shot?md(dayOf(u.shot.at)):'',L[3]),cell(j(u.audit,'合格'),L[4]),cell(u.c.third?j(u.third,'確認')||'待確認':'不需要',L[5]),cell(el('span',{},tag(u.s),' ',el('span',{className:u.late>0?'red':'mut',textContent:verdict(u)}),...(u.backs?[el('span',{className:'mut',textContent:`，退回 ${u.backs} 次`})]:[])),L[6]));return r}))),
    ...flow(a)]}
function flow(a){const t=tplOf(a.i),n=today();if(!t.acts?.length)return[];const d=k=>nth(dn(a.i.start),k),N=Math.max(t.days,...t.acts.map(x=>x[3])),now=Array.from({length:N},(_,k)=>d(k+1)).findIndex(x=>x>=n);
  const g=el('div',{className:'flow'});g.style.gridTemplateColumns=`minmax(150px,1.3fr) repeat(${N},minmax(22px,1fr))`;const put=(e,r,c,s=1)=>{e.style.gridRow=r;e.style.gridColumn=`${c} / span ${s}`;g.append(e)};
  for(let k=1;k<=N;k++)put(el('span',{className:'fd'+(now===k-1?' now':''),textContent:k,title:ds(d(k))}),1,k+1);
  t.acts.forEach(([w,x,f,e],r)=>{put(el('span',{className:'fl',textContent:`${w}　${x}`}),r+2,1);put(el('i',{className:'fb',title:`${md(d(f))} 到 ${md(d(e))}`}),r+2,f+1,e-f+1)});
  t.cps.forEach((c,k)=>put(el('span',{className:'fc',textContent:k+1,title:c.name}),t.acts.length+2,c.day+1));put(el('span',{className:'fl',textContent:'查核點'}),t.acts.length+2,1);
  return[el('h2',{className:'sec',textContent:`施工流程，共 ${N} 個工作天`}),el('div',{className:'wide'},g)]}
function gantt(All){const hid=All.filter(a=>a.s==='done').length,A=allG||hid===All.length?All:All.filter(a=>a.s!=='done');const n=today(),R=[];for(const a of A){const t=tplOf(a.i),T=trades(t);for(const w of T){const U=a.U.filter(u=>u.t===w),ac=(t.acts||[]).filter(x=>x[0]===w),s=nth(dn(a.i.start),ac.length?Math.min(...ac.map(x=>x[2])):1),e=Math.max(...U.map(u=>u.plan),ac.length?nth(dn(a.i.start),Math.max(...ac.map(x=>x[3]))):0),sh=U.flatMap(u=>u.ev.filter(x=>x.stage==='shot').map(x=>dayOf(x.at)));const k=sum(U);
      R.push({a,w,s,e,f:sh.length?Math.min(...sh):null,g:k==='done'?Math.max(...U.map(u=>u.done)):n,k,late:Math.max(0,...U.filter(u=>u.s!=='done').map(u=>u.late)),first:w===T[0]})}R.push({a,w:t.last||'完成',s:pour(a.i),mark:true})}
  const lo=Math.min(...R.map(r=>r.s),...R.map(r=>r.f??1e9))-2,hi=Math.max(...R.map(r=>r.e??r.s),n)+4,W=11,X=d=>(d-lo)*W,line=el('div',{className:'gt'});line.style.width=X(hi)+110+'px';
  const ax=el('div',{className:'gr ax'},el('span'));const at=el('div');for(let d=lo+((8-(lo+4)%7)%7);d<hi;d+=7){const s=el('span',{textContent:md(d)});s.style.left=X(d)+'px';at.append(s)}ax.append(at);line.append(ax);
  for(const r of R){const t=el('div'),i=(c,a,b,ti)=>{const e=el('i',{className:c,title:ti});e.style.left=X(a)+'px';if(b!==undefined)e.style.width=(b-a+1)*W+'px';t.append(e)};
    if(r.mark)i('pour',r.s,undefined,`${r.w} ${ds(r.s)}`);else{i('pl',r.s,r.e,`計畫 ${md(r.s)} 到 ${md(r.e)}`);if(r.f!==null)i('ac s-'+(r.k==='part'?'done':r.k),r.f,Math.max(r.f,r.g),`實際 ${md(r.f)} 到 ${md(r.g)}，${WORD[r.k]}`);if(r.late){const e=el('em',{className:'red',textContent:`落後 ${r.late} 天`});e.style.left=X(Math.max(r.e,r.g)+1)+6+'px';t.append(e)}}
    line.append(el('div',{className:'gr'+(r.first?' top':'')},el('span',{},r.first?el('b',{textContent:r.a.i.floor+' '}):'',r.w),t))}
  const nl=el('div',{className:'nowl',title:'今天'});nl.style.left=X(n)+96+'px';line.append(nl);const w=el('div',{className:'wide gw'},line);requestAnimationFrame(()=>{w.scrollLeft=Math.max(0,X(n)-w.clientWidth/2+60)});
  return[...(hid&&hid<All.length?[el('div',{className:'row',style:'margin-bottom:10px'},btn(allG?'隱藏已完成的項目':`顯示已完成的 ${hid} 個項目`,()=>{allG=!allG;S.draw()}))]:[]),w,el('p',{className:'legend'},el('span',{},el('i',{className:'pl'}),'計畫'),el('span',{},el('i',{className:'s-done'}),'實際，已合格'),el('span',{},el('i',{className:'s-shot'}),'等稽核'),el('span',{},el('i',{className:'s-back'}),'退回'),el('span',{},el('i',{className:'pour'}),'灌漿或最後一天'),el('span',{},el('i',{className:'nowk'}),'今天')),el('p',{className:'mut',textContent:'實際的長條從第一次拍照開始，到最後一次合格為止；還沒全部合格就畫到今天。'})]}
function curve(A){const n=today(),U=A.map(a=>a.U),lo=Math.min(...A.map(a=>free(dn(a.i.start)))),hi=Math.max(...U.flat().map(u=>Math.max(u.plan,u.done??0)),n),span=Math.max(1,hi-lo),step=Math.max(1,Math.ceil(span/160)),W=Math.max(320,Math.min(900,$('prog').clientWidth-32)),H=W<500?260:340,l=44,r=16,t=16,b=30,X=d=>l+(d-lo)/span*(W-l-r),Y=v=>t+(1-v)*(H-t-b);
  const line=(f,end)=>{const o=[];for(let d=lo;;d=Math.min(end,d+step)){o.push(`${X(d).toFixed(1)},${Y(f(d)).toFixed(1)}`);if(d>=end)break}return o.join(' ')},pl=d=>mean(U,x=>share(x,u=>u.plan<=d)),ac=d=>mean(U,x=>share(x,u=>u.done!==null&&u.done<=d));
  const last=Math.max(lo,Math.min(n,hi)),p=pl(last),a=ac(last);let s=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="計畫 ${pc(p)}，實際 ${pc(a)}">`;for(const v of[0,.25,.5,.75,1])s+=`<line class="gl" x1="${l}" x2="${W-r}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${l-6}" y="${Y(v)+5}" text-anchor="end">${v*100}%</text>`;
  const k=Math.max(7,Math.ceil(span/7/7)*7);for(let d=lo;d<=hi;d+=k)s+=`<text x="${X(d)}" y="${H-8}" text-anchor="middle">${md(d)}</text>`;
  s+=`<line class="nl" x1="${X(last)}" x2="${X(last)}" y1="${t}" y2="${H-b}"/><polyline class="cp" points="${line(pl,hi)}"/><polyline class="ca" points="${line(ac,last)}"/><circle class="cd" cx="${X(last)}" cy="${Y(a)}" r="5"/></svg>`;
  const d=Math.round(p*100)-Math.round(a*100);return[el('p',{},`今天照計畫應達 ${pc(p)}，實際 ${pc(a)}，`,el('b',{className:d>0?'red':'',textContent:d>0?`落後 ${d}%`:d<0?`超前 ${-d}%`:'如期'}),'。'),el('div',{className:'curve',innerHTML:s}),el('p',{className:'legend'},el('span',{},el('i',{className:'k1'}),'計畫累計'),el('span',{},el('i',{className:'k2'}),'實際累計'),el('span',{},el('i',{className:'nowk'}),'今天')),el('p',{className:'mut',textContent:'每個施工項目的比重相同。項目越多，這條線越有參考價值。'})]}
function prog(){const A=items().map(look),box=$('prog');if(!A.length)return box.replaceChildren(...intro());
  const tabs=el('div',{className:'chips'},...Object.entries(VIEWS).map(([k,t])=>{const b=btn(t,()=>{view=k;S.draw()});b.setAttribute('aria-pressed',k===view);return b}));
  const body={matrix,bars,floors,check,gantt,curve}[view](A),E=S.can.edit()&&!demo;
  box.replaceChildren(...banner(),tabs,el('div',{className:'row bar0'},...sites(),...(E?[btn('新增施工項目',()=>editItem())]:[]),...(S.can.save()&&!demo?[btn('匯出進度表（CSV）',csv)]:[])),...body);tabs.querySelector('[aria-pressed=true]').scrollIntoView({block:'nearest',inline:'nearest'})}
function csv(){const n=e=>e&&S.team()?S.team().name(e.by):'',d=e=>e?S.day(e.at):'';
  S.csv(`施工進度表_${S.day(Date.now()).replaceAll('-','')}.csv`,[['基地','樓層','施工項目','查核點','查核內容','工種','計畫日','施工拍照日','拍照人','稽核判定','稽核日','稽核人','第三方','第三方日期','第三方人員','目前狀態','差異天數','退回次數','最近退回原因'],...items().flatMap(units).map(u=>[u.i.site,u.i.floor,u.i.name,tplOf(u.i).cps.indexOf(u.c)+1,u.c.name,u.t,ds(u.plan),d(u.shot),n(u.shot),u.audit?u.audit.result==='ok'?'合格':'退回':'',d(u.audit),n(u.audit),u.c.third?u.third?u.third.result==='ok'?'確認':'退回':'':'不需要',d(u.third),u.third?.who||'',WORD[u.s],u.late,u.backs,u.why])])}

// ---------- one checkpoint of one trade ----------
const fresh=()=>{prepare();if(!open)return null;const i=(demo?demo.items:P.items).find(x=>x.id===open.i&&!x.deleted),t=i&&tplOf(i),c=t&&t.cps.find(x=>x.id===open.c);return c&&c.trades.includes(open.t)?unit(i,c,open.t):null};
function openUnit(u){open={i:u.i.id,c:u.c.id,t:u.t};extra=null;$('uNote').value='';$('uWho').value='';drawUnit();if(!$('unit').open)$('unit').showModal()}
const allow=u=>({shot:!demo&&(u.s==='none'||u.s==='back'||u.s==='shot')&&(S.lv()===1||S.lv()===3||(S.lv()===2&&u.s==='back')),judge:!demo&&(u.s==='shot'||u.s==='third')&&S.can.audit1()});
function drawUnit(){const u=fresh();if(!u){if($('unit').open)$('unit').close();return}const a=allow(u);
  $('uT').textContent=`${u.i.site} ${name(u.i)}`;$('uS').textContent=`${uName(u)}　${u.t}`;$('uP').replaceChildren(tag(u.s),` 計畫 ${ds(u.plan)}${u.c.when?'，'+u.c.when:''}　`,el('b',{className:u.late>0?'red':'',textContent:verdict(u)}));
  $('uHist').replaceChildren(...[...u.ev].reverse().map(e=>{const has=e.asset||e.blob,r=el('div',{className:'ev'+(e.skip?' skip':'')},has?el('button',{className:'im',onclick:()=>S.zoom(e,`${name(u.i)} ${u.t}`)},el('img',{src:S.thumb(e),alt:STAGE[e.stage]+'照片'})):el('span'),el('div',{},el('b',{textContent:`${STAGE[e.stage]}${e.result==='ok'?e.stage==='third'?'：確認':'：合格':e.result==='back'?'：退回':''}`}),el('span',{textContent:`${S.day(e.at)} ${S.hm(e.at)}${who(e)}${e.who?'，第三方：'+e.who:''}${e.wait?'，待上傳':''}`}),e.note?el('span',{textContent:e.note}):'',e.skip?el('small',{textContent:'這筆晚於其他判定，沒有採用。'}):''));
    const last=e===u.ev.at(-1);if(!demo&&(e.wait||(last&&(S.can.audit1()||(S.lv()===3&&e.stage==='shot'&&e.by===S.team()?.uid&&u.s==='shot'))))){const b=btn(e.wait?'刪除':'撤銷',async()=>{if(b.dataset.on){b.disabled=true;await S.drop(e);drawUnit();S.draw();return}b.dataset.on=1;b.textContent='再按一次，永久刪除'});r.append(b)}return r}),...(u.ev.length?[]:[el('p',{className:'mut',textContent:'還沒有照片。'})]));
  $('uShot').hidden=!a.shot;$('uShot').textContent=u.s==='none'?'拍照':'重拍';$('uShot').className=a.judge?'':'go';$('uJudge').hidden=!a.judge;const th=u.s==='third';$('uWhoL').hidden=$('uWho').hidden=!th;$('uOk').textContent=th?'第三方確認':'合格';$('uAdd').textContent=extra?'已加照片，重拍':th?'拍第三方照片':'加拍稽核照片';$('uErr').textContent=''}
const send=(u,d)=>S.post({kind:'check',item:u.i.id,cp:u.c.id,trade:u.t,result:'',note:'',who:'',...d,at:Math.max(d.at||Date.now(),(u.ev.at(-1)?.at||0)+1)});
const lastPhoto=u=>[...u.ev].reverse().find(e=>e.asset||e.blob)||null;
const back=()=>{drawUnit();if(fresh()&&!$('unit').open)$('unit').showModal()};
P.bind=s=>{S=s;
  $('uShot').onclick=()=>{const u=fresh();if(!u||!allow(u).shot)return;$('unit').close();S.capture({title:`${name(u.i)}　${u.t}`,sub:uName(u),old:lastPhoto(u),cancel:back,ok:(blob,note,at)=>{const v=fresh();if(v)send(v,{stage:'shot',blob,note,at});back()}})};
  $('uAdd').onclick=()=>{const u=fresh();if(!u)return;$('unit').close();S.capture({title:`${name(u.i)}　${u.t}`,sub:u.s==='third'?'第三方照片':'稽核照片',old:lastPhoto(u),cancel:back,ok:(blob,note)=>{extra=blob;if(note&&!$('uNote').value)$('uNote').value=note;back()}})};
  const judge=r=>{const u=fresh();if(!u||!allow(u).judge)return;const note=$('uNote').value.trim(),th=u.s==='third',w=$('uWho').value.trim();if(r==='back'&&!note){$('uErr').textContent='退回時請寫下原因，施工人員才知道要改什麼。';$('uNote').focus();return}if(th&&!w){$('uErr').textContent='請填第三方單位或人員。';$('uWho').focus();return}
    send(u,{stage:th?'third':'audit',result:r,note,who:th?w:'',...(extra?{blob:extra}:{})});extra=null;$('uNote').value='';drawUnit();S.draw()};
  $('uOk').onclick=()=>judge('ok');$('uBack').onclick=()=>judge('back');$('uX').onclick=()=>$('unit').close();
  $('iX').onclick=()=>$('itemD').close();$('iSave').onclick=saveItem;$('iDel').onclick=delItem;$('iStart').oninput=$('iTpl').onchange=preview;$('iFloor').oninput=preview;$('iSeq').onchange=preview;
  $('tX').onclick=()=>$('tplD').close();$('tAdd').onclick=()=>$('tCps').append(cpRow({id:'c'+Date.now().toString(36),name:'',when:'',day:1,trades:['模板'],third:false}));$('tSave').onclick=saveTpl;$('tNew').onclick=()=>editTpl();
  $('gRest').onchange=$('gLate').onchange=()=>saveCfg({rest:JSON.parse($('gRest').value),late:$('gLate').value});
  $('gOff').onchange=()=>{const L=$('gOff').value.split(/[\s,、，]+/).filter(Boolean).map(x=>x.replaceAll('/','-').split('-').map((v,i)=>i?v.padStart(2,'0'):v).join('-')),bad=L.find(x=>!real(x));$('gErr').textContent=bad?`「${bad}」不是日期，請用 2027-01-01 這種寫法。`:'';if(!bad)saveCfg({off:[...new Set(L)].sort()})}};
const real=x=>/^\d{4}-\d\d-\d\d$/.test(x)&&!isNaN(dn(x))&&ds(dn(x))===x;

// ---------- items ----------
function editItem(i){editing=i||null;const L=[...new Set([...S.siteNames(),...P.items.map(x=>x.site)])];$('iH').textContent=i?'修改施工項目':'新增施工項目';$('iSites').replaceChildren(...L.map(s=>el('option',{value:s})));
  $('iTpl').replaceChildren(...conf().tpls.map(t=>el('option',{value:t.id,textContent:`${t.name}（${t.days} 個工作天）`})));$('iTpl').value=i?i.tpl:conf().tpls[0].id;$('iTpl').disabled=!!i;
  $('iSite').value=i?i.site:site||L[0]||'';$('iFloor').value=i?i.floor:'';$('iName').value=i?i.name:'結構體';$('iStart').value=i?i.start:S.day(Date.now());$('iSeqL').hidden=!!i;$('iDel').hidden=!i;$('iDel').textContent='刪除這個項目';$('iErr').textContent='';
  $('iDates').replaceChildren(...(i?[el('p',{className:'mut',textContent:'個別查核點的計畫日。空白就照查核流程自動計算。'}),...tplOf(i).cps.map((c,k)=>{const n=el('input',{type:'date',value:i.dates?.[c.id]||''});n.dataset.c=c.id;return el('label',{},`${k+1}　${c.name}（自動：${ds(nth(dn(i.start),c.day))}）`,n)})]:[]));preview();$('itemD').showModal()}
const floorsIn=()=>$('iFloor').value.split(/[、,，\s]+/).filter(Boolean);
function chain(){const t=conf().tpls.find(x=>x.id===$('iTpl').value),F=floorsIn();let s=dn($('iStart').value);return F.map(f=>{const st=free(s),e=nth(st,t.days);if($('iSeq').checked)s=e+1;return{f,s:st,e}})}
function preview(){prepare();$('iPre').textContent='';if(!real($('iStart').value))return;const C=editing?chain().slice(0,1):chain();if(C.length)$('iPre').textContent=C.map(c=>`${c.f}：${ds(c.s)} 到 ${ds(c.e)}`).join('；')}
async function saveItem(){const E=t=>$('iErr').textContent=t,sv=$('iSite').value.trim(),nm=$('iName').value.trim(),F=floorsIn(),st=$('iStart').value;if(!sv||!nm||!F.length||!real(st))return E('請填基地、樓層、項目名稱和開始日。');if(editing&&F.length>1)return E('修改時只能填一個樓層。');
  const dup=F.find((f,k)=>F.indexOf(f)!==k||P.items.some(x=>!x.deleted&&x.id!==editing?.id&&x.site===sv&&x.floor===f&&x.name===nm));if(dup)return E(`${sv} ${dup} ${nm} 已經有了。`);$('iSave').disabled=true;let ok=true;
  if(editing){const dates={};for(const n of $('iDates').querySelectorAll('input'))if(n.value)dates[n.dataset.c]=n.value;const d={site:sv,floor:F[0],name:nm,start:st,dates};if(ok=await S.write('items/'+editing.id,'update',d))Object.assign(P.items.find(x=>x.id===editing.id)||{},d)}
  else for(const c of chain()){const id=S.uid(),v={site:sv,floor:c.f,name:nm,tpl:$('iTpl').value,start:ds(c.s),dates:{},deleted:false};if(!(ok=await S.write('items/'+id,'set',v)))break;if(!P.items.some(x=>x.id===id))P.items.push({id,...v})}
  $('iSave').disabled=false;if(!ok)return E('沒有全部存到，請檢查後再試一次。');$('itemD').close();S.draw()}
async function delItem(){const b=$('iDel');if(b.textContent==='刪除這個項目'){b.textContent='再按一次，刪除這個項目';return}const i=P.items.find(x=>x.id===editing.id);if(!await S.write('items/'+i.id,'update',{deleted:true}))return;i.deleted=true;$('itemD').close();S.draw();S.toast('已刪除 '+name(i),()=>{i.deleted=false;S.write('items/'+i.id,'update',{deleted:false});S.draw()})}

// ---------- inspection flows and calendar ----------
const saveCfg=async d=>{const v={...conf(),...d};if(await S.write('settings/prog','set',v)){P.cfg=v;S.draw();return true}return false};
P.settings=()=>{prepare();const c=conf();$('gRest').value=JSON.stringify(c.rest||[]);$('gLate').value=c.late||'cal';$('gOff').value=(c.off||[]).join('\n');$('gErr').textContent='';$('gT').replaceChildren(...c.tpls.map(t=>el('div',{className:'site',style:'grid-template-columns:1fr auto'},el('span',{textContent:`${t.name}，${t.cps.length} 個查核點`}),btn('修改',()=>editTpl(t)))))};
let tid=null;
const cpRow=c=>{const r=el('fieldset',{className:'cp'});r.dataset.id=c.id;const f=(l,k,v,t='text')=>{const i=el('input',{type:t,value:v});i.dataset.k=k;return el('label',{},l,i)},x=el('input',{type:'checkbox',checked:c.third});x.dataset.k='third';r.append(f('查核內容','name',c.name),f('時機','when',c.when),f('第幾個工作天','day',c.day,'number'),f('工種，用頓號分開','trades',c.trades.join('、')),el('label',{className:'ck'},x,'需要第三方確認'),btn('刪除這個查核點',()=>r.remove()));return r};
function editTpl(t){tid=t?.id||null;t??={name:'',days:10,last:'完成',cps:[],acts:[]};$('tName').value=t.name;$('tDays').value=t.days;$('tLast').value=t.last||'';$('tCps').replaceChildren(...t.cps.map(cpRow));$('tActs').value=(t.acts||[]).map(a=>a.join('，')).join('\n');$('tErr').textContent=t.cps.length&&P.items.some(i=>i.tpl===tid&&!i.deleted)?'修改後，使用這套流程的項目會一起重新計算。':'';$('tplD').showModal()}
async function saveTpl(){const E=t=>$('tErr').textContent=t,nm=$('tName').value.trim(),days=+$('tDays').value,cps=[...$('tCps').children].map(r=>{const g=k=>r.querySelector(`[data-k=${k}]`);return{id:r.dataset.id,name:g('name').value.trim(),when:g('when').value.trim(),day:+g('day').value,trades:[...new Set(g('trades').value.split(/[、,，\s]+/).filter(Boolean))],third:g('third').checked}}).sort((a,b)=>a.day-b.day);
  const good=d=>Number.isInteger(d)&&d>0&&d<=400;if(!nm||!good(days))return E('請填流程名稱，工作天數要在 1 到 400 之間。');if(!cps.length||cps.some(c=>!c.name||!c.trades.length||!good(c.day)))return E('每個查核點都要有內容、工作天和工種。');if(cps.some(c=>c.day>days))return E('查核點的工作天不能超過總天數。');
  const acts=[];for(const l of $('tActs').value.split('\n').map(x=>x.trim()).filter(Boolean)){const p=l.split(/[，,]/).map(x=>x.trim()),e=+p.pop(),f=+p.pop(),w=p.shift();if(!w||!p.length||!good(f)||!good(e)||e<f||e>days)return E(`這行看不懂：「${l}」。請寫成：工種，工作，開始天，結束天。`);acts.push([w,p.join('，'),f,e])}
  const v={id:tid||'t'+Date.now().toString(36),name:nm,days,last:$('tLast').value.trim(),cps,acts},L=conf().tpls;if(await saveCfg({tpls:tid?L.map(x=>x.id===tid?v:x):[...L,v]})){$('tplD').close();P.settings()}else E('沒有存到，請再試一次。')}

// ---------- sample data, kept in memory only ----------
function startDemo(){const cfg=P.cfg,t=cfg.tpls[0];demo={cfg,items:[],checks:[]};prepare();const n=today(),k=t.cps[Math.min(3,t.cps.length-1)].day;let s=n;for(let c=k-1;c>0;)if(!rests(--s))c--;const prev=x=>{for(let c=t.days;c>0;)if(!rests(--x))c--;return x},st=[];st[3]=free(s);for(let f=2;f>=0;f--)st[f]=prev(st[f+1]);for(let f=4;f<7;f++)st[f]=free(nth(st[f-1],t.days)+1);
  let q=0;const add=(i,c,w,stage,d,h,result='',note='',who='')=>demo.checks.push({id:'d'+ ++q,item:i.id,cp:c.id,trade:w,stage,result,note,who,at:new Date(ds(d)+'T00:00:00').getTime()+h*36e5});
  st.forEach((x,f)=>{const i={id:'demo'+f,site:'示意工地',floor:f+1+'F',name:'結構體',tpl:t.id,start:ds(x)};demo.items.push(i);t.cps.forEach((c,m)=>c.trades.forEach((w,g)=>{const d=planned(i,c);
      const pass=(d,l=0)=>{add(i,c,w,'shot',d+l,9);add(i,c,w,'audit',d+l,14,'ok');if(c.third)add(i,c,w,'third',d+l,16,'ok','','監造')};
      if(f<3)pass(d,f===2&&m===t.cps.length-1?2:0);else if(f===3){if(m===0||m===2)pass(d);else if(m===1){if(g===0){add(i,c,w,'shot',d,9);add(i,c,w,'audit',d,14,'back','保護層墊塊不足');pass(d+1)}else{add(i,c,w,'shot',d,10);add(i,c,w,'audit',d,15,'back','出線盒位置和圖面不符')}}else if(m===3)add(i,c,w,'shot',Math.min(d,n),0.1)}}))});site='';cur=null;S.draw()}
P.draw=v=>{prepare();if(v!=='dash')$('dash').replaceChildren();if(v!=='prog')$('prog').replaceChildren();if(v==='dash')dash();else if(v==='prog')prog();if($('unit').open&&!$('uNote').matches(':focus')&&!$('uWho').matches(':focus')){const e=$('uErr').textContent;if(![...$('uHist').querySelectorAll('[data-on]')].length)drawUnit();$('uErr').textContent=e}};
}
