// 管理員：帳號、平面圖、設定、備份
{
const { $, el, data: D, api, ROLES, during, ask, toast } = SP;
const A = {};
let users = [], editing = null;

A.draw = () => { plans(); settings(); };
A.open = async () => { A.draw(); $('uErr').textContent = ''; try { users = await api.call('userList'); drawUsers(); } catch (e) { $('uErr').textContent = e.msg; } SP.backup.oldPhone().then(o => { $('oldBox').hidden = !o; if (o) $('oldTxt').textContent = `這支手機的舊版 App 裡有 ${o.data.plans.length} 張平面圖、${o.data.points.filter(p => !p.deleted).length} 個定位點、${o.data.photos.length} 張照片，可以搬進新系統。舊資料不會刪除。`; }); };

// ---- 帳號 ----
function drawUsers() {
  const order = Object.keys(ROLES);
  $('users').replaceChildren(...[...users].sort((a, b) => b.active - a.active || order.indexOf(a.role) - order.indexOf(b.role)).map(u => el('li', { className: u.active ? '' : 'off' },
    el('div', {}, el('b', { textContent: u.name }), el('span', { textContent: `${ROLES[u.role].name}，帳號 ${u.u}${u.active ? '' : '，已停用'}` })), el('button', { textContent: '修改', onclick: () => openUser(u) }))));
}
function openUser(u) {
  editing = u; $('uTitle').textContent = u ? '修改帳號' : '新增帳號'; $('uName').value = u?.name || ''; $('uLogin').value = u?.u || ''; $('uRole').value = u?.role || 'field'; $('uActive').checked = u ? u.active : true;
  $('uPass').value = $('uPass2').value = ''; $('uPassHint').textContent = u ? '不改密碼就留空白。改密碼後，這個帳號要重新登入。' : '至少 8 個字。設好後，請用安全的方式告訴本人。'; $('uFormErr').textContent = '';
  const me = u?.id === D.me().id; $('uRole').disabled = $('uActive').disabled = me; $('userD').showModal();
}
$('uAdd').onclick = () => openUser(null); $('uX').onclick = () => $('userD').close();
$('uForm').onsubmit = e => {
  e.preventDefault(); const err = t => { $('uFormErr').textContent = t; }, u = $('uLogin').value.trim(), p = $('uPass').value, rename = editing && editing.u !== u.toLowerCase();
  if (!$('uName').value.trim() || !u) return err('請填姓名和帳號。');
  if ((!editing || rename) && !p) return err(rename ? '改帳號名稱時，要一起設定新密碼。' : '請設定密碼。');
  if (p && (api.passwordProblem(p) || p !== $('uPass2').value)) return err(api.passwordProblem(p) || '兩次密碼不一樣。');
  during($('uOk'), $('uFormErr'), async () => {
    const self = editing?.id === D.me().id, user = { id: editing?.id, u, name: $('uName').value, role: $('uRole').value, active: $('uActive').checked };
    if (p) user.key = await api.key(u, p);
    await api.call('userSave', { user }); $('userD').close(); $('uPass').value = $('uPass2').value = '';
    if (self && p) { const r = await api.call('login', { u, key: user.key }); api.setSession(r); } // 自己改了密碼，換一張新的登入憑證
    toast('帳號已儲存'); users = await api.call('userList'); drawUsers(); if (self) SP.app.roleChanged();
  });
};

// ---- 平面圖、編號、設定 ----
function plans() { $('plist').replaceChildren(...D.plans.map(l => el('li', {}, el('div', {}, el('b', { textContent: `${l.site} ${l.floor}` }), el('span', { textContent: `${D.live().filter(p => p.plan === l.id).length} 個定位點` })), el('button', { textContent: '更換底圖', onclick: () => SP.importer.open(l.site, l.floor) })))); }
$('impOpen').onclick = () => SP.importer.open();
let saving = Promise.resolve();
const save = s => { D.settings = s; saving = saving.then(() => D.write('settingsSave', { settings: s })).then(() => { D.onChange(); toast('設定已儲存'); }, async e => { toast(e.msg || '沒有存到。'); await D.sync().catch(() => {}); settings(true); }); };
function settings(force) {
  if (!force && $('sites').contains(document.activeElement)) return;
  const s = D.settings, names = [...new Set([...Object.keys(s.sites), ...D.plans.map(l => l.site)])];
  $('sites').replaceChildren(...names.map(n => el('label', { className: 'pair' }, el('span', { textContent: n }), el('input', { value: s.sites[n] || '', maxLength: 10, onchange: e => { const v = e.target.value.trim(), s = D.settings; if (!v || Object.entries(s.sites).some(([k, c]) => k !== n && c === v)) { toast('代號不能空白，也不能重複。'); e.target.value = s.sites[n] || ''; return; } save({ ...s, sites: { ...s.sites, [n]: v } }); } }))));
  $('digits').value = s.digits;
}
$('digits').onchange = () => save({ ...D.settings, digits: +$('digits').value });

// ---- 備份 ----
const say = t => { $('bErr').textContent = t; };
$('bOut').onclick = () => during($('bOut'), $('bErr'), async () => say(await SP.backup.exportAll(say)));
$('bIn').onclick = () => { $('bFile').value = ''; $('bFile').click(); };
const bring = (btn, f) => during(btn, $('bErr'), async () => { try { say(await f($('bOver').value === '1')); } catch (e) { throw { msg: (e.msg || '匯入中斷。') + ' 已匯入的部分會保留，可以再試一次。' }; } finally { D.onChange(); } });
$('bFile').onchange = () => { const f = $('bFile').files[0]; if (f) bring($('bIn'), over => SP.backup.importZip(f, over, say)); };
$('oldGo').onclick = async () => { const o = await SP.backup.oldPhone(); if (o && await ask('把這支手機舊版 App 的資料搬進新系統？', '開始搬')) bring($('oldGo'), over => SP.backup.importFrom(o, over, say)); };
SP.admin = A;
}
