// 啟動、登入、三種模式的畫面切換
{
const { $, el, data: D, api, ROLES, during, toast, ask } = SP;
const TABS = { // 每種角色看到的分頁，第一個是登入後的首頁
  field: [['map', '平面圖'], ['list', '整理']],
  inspector: [['todo', '待檢查'], ['map', '平面圖'], ['list', '整理']],
  admin: [['map', '平面圖'], ['todo', '待檢查'], ['list', '整理'], ['admin', '管理']],
};
const App = { tab: null };
const gate = id => { for (const g of ['gServer', 'gSetup', 'gLogin']) $(g).hidden = g !== id; $('gate').hidden = !id; $('main').hidden = !!id; if (id && matchMedia('(hover:hover)').matches) $(id).querySelector('input')?.focus({ preventScroll: true }); };

// ---- 登入前 ----
App.start = async () => {
  if (!SP.config.demo && !api.server()) return gate('gServer');
  $('changeServer').hidden = !!SP.config.server || SP.config.demo;
  if (api.session) return enter();
  gate('gLogin'); $('lWait').textContent = '';
  try { const s = await api.call('status'); if (s.setup && !api.session) { gate('gSetup'); } } catch (e) { if (!api.session) $('lWait').textContent = e.msg; }
};
$('gServer').onsubmit = e => { e.preventDefault(); const u = $('srvUrl').value.trim(); if (!api.URL_RULE.test(u)) { $('srvErr').textContent = '網址要像 https://script.google.com/macros/s/…/exec，請從「管理部署作業」複製。'; return; }
  during($('srvOk'), $('srvErr'), async () => { const was = api.keep.get('server'); api.keep.set('server', u); try { await api.call('status'); } catch (x) { api.keep.set('server', was); throw x; } App.start(); }); };
$('changeServer').onclick = () => { $('srvUrl').value = api.server(); gate('gServer'); };
$('gLogin').onsubmit = e => {
  e.preventDefault(); const u = $('lUser').value, p = $('lPass').value; if (!u.trim() || !p) { $('logErr').textContent = '請輸入帳號和密碼。'; return; }
  during($('logOk'), $('logErr'), async () => { const r = await api.call('login', { u, key: await api.key(u, p) }); api.setSession(r); $('lPass').value = ''; await enter(); });
};
$('peek').onclick = () => { const on = $('lPass').type === 'password'; $('lPass').type = on ? 'text' : 'password'; $('peek').textContent = on ? '隱藏' : '顯示'; $('peek').setAttribute('aria-pressed', on); };
// 第一次設定：三種角色各一組帳號密碼
$('setAcc').replaceChildren(...Object.entries(ROLES).map(([r, { name, does }]) => el('fieldset', {}, el('legend', { textContent: name }), el('p', { className: 'mut', textContent: does }),
  ...[['n', '姓名（會記在照片上）', 'text', 'off'], ['u', '帳號（英文或數字，3 個字以上）', 'text', 'off'], ['p', '密碼（至少 8 個字）', 'password', 'new-password'], ['q', '再輸入一次密碼', 'password', 'new-password']].map(([k, label, type, autocomplete]) => el('label', {}, label, el('input', { id: `a_${r}_${k}`, type, autocomplete, attrs: k === 'u' ? { autocapitalize: 'none', spellcheck: 'false' } : {} }))))));
$('gSetup').onsubmit = e => {
  e.preventDefault(); const err = t => { $('setErr').textContent = t; }, list = Object.keys(ROLES).map(role => ({ role, name: $(`a_${role}_n`).value.trim(), u: $(`a_${role}_u`).value.trim().toLowerCase(), p: $(`a_${role}_p`).value, q: $(`a_${role}_q`).value }));
  for (const a of list) { const n = ROLES[a.role].name; if (!a.name || !a.u || !a.p) return err(`${n}還有欄位沒填。`); if (!/^[a-z0-9_.-]{3,30}$/.test(a.u)) return err(`${n}的帳號請用 3 到 30 個英文字母、數字、底線、點或減號。`); if (api.passwordProblem(a.p)) return err(`${n}：${api.passwordProblem(a.p)}`); if (a.p !== a.q) return err(`${n}兩次密碼不一樣。`); }
  if (new Set(list.map(a => a.u)).size < 3) return err('三組帳號不能重複。'); if (new Set(list.map(a => a.p)).size < 3) return err('三組密碼要不同，不然等於沒有分權限。');
  during($('setOk'), $('setErr'), async () => {
    const accounts = []; for (const { role, name, u, p } of list) accounts.push({ role, name, u, key: await api.key(u, p) });
    await api.call('setup', { code: $('setCode').value.replace(/\s/g, ''), accounts }); for (const i of $('gSetup').querySelectorAll('input')) i.value = ''; gate('gLogin'); $('lWait').textContent = '三組帳號已經設好，請登入。';
  });
};

// ---- 登入後 ----
async function enter() {
  SP.map.sel = null; SP.map.plan = null; SP.map.mode = 'shoot'; await D.load(); if (!api.session) return;
  gate(null); shell(); App.go(TABS[D.me().role][0][0]);
  try { await D.sync(); } catch { /* 畫面上方會顯示狀態 */ }
  D.flush(); SP.map.resize();
}
function shell() {
  const u = D.me(); document.body.dataset.role = u.role; $('role').textContent = ROLES[u.role].name; $('me').textContent = u.name;
  $('tabs').replaceChildren(...TABS[u.role].map(([k, t]) => el('button', { data: { k }, onclick: () => App.go(k) }, t, k === 'todo' ? el('i', { id: 'tCount' }) : null)));
}
App.roleChanged = () => { if (!$('main').hidden && api.session) { shell(); App.go(App.tab); } };
App.go = k => {
  if (!TABS[D.me().role].some(t => t[0] === k)) k = TABS[D.me().role][0][0];
  App.tab = k; for (const v of ['map', 'todo', 'list', 'admin']) $('v-' + v).hidden = v !== k;
  for (const b of $('tabs').children) b.dataset.k === k ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  if (k === 'admin') SP.admin.open(); draw(); if (k === 'map') SP.map.resize();
};
function draw() {
  if (!api.session || $('main').hidden) return;
  ({ map: SP.map.draw, todo: SP.organize.drawTodo, list: SP.organize.draw, admin: SP.admin.draw })[App.tab]?.();
  const c = $('tCount'), n = SP.organize.todo().length; if (c) { c.textContent = n || ''; c.hidden = !n; }
  const m = $('msg'), kids = [], bad = D.queue.filter(q => q.err).length;
  if (!D.loaded) kids.push(D.offline ? '連不上後台，請檢查網路。' : '讀取中…'); else if (D.offline) kids.push('目前離線，顯示上次的資料。' + (D.can(['field', 'admin']) ? '照樣可以拍照，連上網路後會自動上傳。' : ''));
  else if (!D.plans.length) kids.push(D.can(['admin']) ? '還沒有平面圖。請到「管理」匯入備份或圖面。' : '還沒有平面圖，請管理員先設定。');
  if (D.queue.length) kids.push(`${D.queue.length} 張照片還沒上傳，暫存在這支手機${bad ? `（${bad} 張有問題）` : ''}。`, bad ? el('button', { textContent: '查看有問題的照片', onclick: () => { const xs = D.allShots().filter(x => x.err); if (xs.length) SP.viewer.open(xs[0], xs); } }) : '', el('button', { textContent: '立即上傳', onclick: () => D.flush(true) }));
  m.replaceChildren(...kids); m.hidden = !kids.length;
}
D.onChange = draw;

// ---- 帳號選單 ----
$('acc').onclick = () => { const u = D.me(); $('mName').textContent = u.name; $('mRole').textContent = `${ROLES[u.role].name}，帳號 ${u.u}`; $('liveS').value = SP.camera.liveOn() ? '1' : '0'; $('camSet').hidden = !D.can(['field', 'admin']); $('ver').textContent = '版本 ' + SP.version; $('pwBox').open = false; $('menu').showModal(); };
$('menuX').onclick = () => $('menu').close();
$('liveS').onchange = () => api.keep.set('live', $('liveS').value);
$('pwForm').onsubmit = e => {
  e.preventDefault(); const u = D.me(), p = $('pwNew').value, bad = api.passwordProblem(p) || (p !== $('pwNew2').value ? '兩次新密碼不一樣。' : ''); if (bad) { $('pwErr').textContent = bad; return; }
  during($('pwOk'), $('pwErr'), async () => { const r = await api.call('passwordChange', { old: await api.key(u.u, $('pwOld').value), key: await api.key(u.u, p) }); api.setSession({ ...api.session, t: r.t }); e.target.reset(); $('menu').close(); toast('密碼已更改，其他裝置要重新登入。'); });
};
async function leave(text) {
  await SP.camera.rescue();
  SP.camera.stop(); for (const d of document.querySelectorAll('dialog[open]')) d.close();
  api.setSession(null); await D.forget(); gate('gLogin'); $('lWait').textContent = text || ''; $('logErr').textContent = '';
}
$('logout').onclick = async () => {
  if (D.queue.length && !await ask(`還有 ${D.queue.length} 張照片沒上傳。登出後照片會留在這支手機，要用同一個帳號再登入才會上傳。`, '還是要登出')) return;
  api.call('logout').catch(() => {}); leave();
};
let leaving = false;
api.onExpired = async () => { if (leaving) return; leaving = true; await leave('登入已失效，請重新登入。還沒上傳的照片會留在手機裡。'); leaving = false; };

// ---- 自動更新 ----
const tick = () => { if (!document.hidden && api.session && !$('main').hidden) { D.sync().catch(() => {}); D.flush(); } };
setInterval(tick, 60000); addEventListener('online', tick); document.addEventListener('visibilitychange', tick);
/** Android 外殼的返回鍵 */
globalThis.appBack = () => {
  if (SP.camera.open) { SP.camera.stop(); return true; }
  const d = [...document.querySelectorAll('dialog[open]')].pop(); if (d) { d.id === 'review' ? $('rNo').click() : d.close(); return true; }
  if (api.session && App.tab !== TABS[D.me().role][0][0]) { App.go(TABS[D.me().role][0][0]); return true; }
  return false;
};
SP.app = App;
}
