// 示範版：在瀏覽器裡跑同一份後台程式，資料只在記憶體，重新整理就清空。沒有真正的保護作用。
{
const { api, el, $ } = SP, PASS = { field: 'demo-field', inspector: 'demo-check', admin: 'demo-admin' };
const post = body => JSON.parse(doPost({ postData: { contents: body } }).getContent()), run = (a, t, o) => { const r = post(JSON.stringify({ ...o, a, t })); if (!r.ok) throw new Error(a + '：' + r.msg); return r.data; };
/** 畫一張假照片，清楚標示「示範」。 */
function picture(code, name, dark) {
  const c = el('canvas', { width: 1200, height: 900 }), x = c.getContext('2d'), wall = dark ? '#2b2b29' : '#b9b5a9', floor = dark ? '#1d1d1b' : '#8f8a7c';
  x.fillStyle = wall; x.fillRect(0, 0, 1200, 900); x.fillStyle = floor; x.beginPath(); x.moveTo(0, 900); x.lineTo(0, 700); x.lineTo(380, 560); x.lineTo(820, 560); x.lineTo(1200, 700); x.lineTo(1200, 900); x.fill();
  x.fillStyle = dark ? '#3a3a37' : '#d3cfc3'; x.fillRect(380, 200, 440, 360); x.strokeStyle = dark ? '#4a4a46' : '#77736a'; x.lineWidth = 10; for (const [a, b] of [[0, 380], [1200, 820]]) { x.beginPath(); x.moveTo(a, 40); x.lineTo(b, 200); x.lineTo(b, 560); x.stroke(); }
  x.strokeStyle = dark ? '#7a3030' : '#cf2222'; x.lineWidth = 16; x.beginPath(); x.moveTo(0, 170); x.lineTo(430, 260); x.lineTo(1200, 260); x.stroke();
  x.fillStyle = '#141412cc'; x.fillRect(0, 780, 1200, 120); x.fillStyle = '#ffd21f'; x.font = 'bold 52px sans-serif'; x.fillText(`示範照片　${code} ${name}`, 36, 858); return c;
}
async function seed() {
  const code = 初始化(), names = { field: '示範 現場', inspector: '示範 檢查', admin: '示範 管理' }, accounts = [];
  for (const role in PASS) accounts.push({ role, name: names[role], u: role === 'inspector' ? 'check' : role, key: await api.key(role === 'inspector' ? 'check' : role, PASS[role]) });
  run('setup', null, { code, accounts }); const T = {}; for (const a of accounts) T[a.role] = run('login', null, a).t;
  const d = await (await fetch('demo-data.json')).json(); run('settingsSave', T.admin, { settings: d.settings });
  for (const l of d.plans) run('planSave', T.admin, { plan: { ...l, image: await SP.toB64(await (await fetch(l.file)).blob()) } });
  run('pointSave', T.admin, { points: d.points });
  const now = Date.now(), H = 36e5, shots = [['a-1f-01', 50, '合格', ''], ['a-1f-02', 49, '需重拍', '畫面太暗，看不到管線接頭，請補光再拍'], ['a-1f-03', 1, '', ''], ['a-b1-01', 26, '合格', ''], ['a-b1-03', 25, '', ''], ['b-b1-01', .5, '', '']];
  for (const [i, [pid, ago, status, comment]] of shots.entries()) {
    const p = d.points.find(q => q.id === pid), c = picture(d.codes[pid], p.name, status === '需重拍'), full = await SP.canvasBlob(c, 'image/jpeg', .85);
    run('photoAdd', T.field, { id: 'demo' + i, pid, at: now - ago * H, note: '', full: await SP.toB64(full), thumb: await SP.toB64(await SP.shrink(full, 320, .75)) }); if (status) run('photoReview', T.inspector, { id: 'demo' + i, status, comment });
  }
  for (const t of Object.values(T)) run('logout', t);
}
api.transport = async body => { await new Promise(r => setTimeout(r, 150)); return doPost({ postData: { contents: body } }).getContent(); };
api.setSession(null);
$('demo').hidden = false;
$('demo').append(el('b', { textContent: '示範版，選一種身分試用' }), el('div', { className: 'row', style: 'margin:10px 0' }, ...[['field', 'field', '使用端'], ['inspector', 'check', '檢查員'], ['admin', 'admin', '管理員']].map(([r, u, n]) => el('button', { type: 'button', textContent: n, onclick: () => { $('lUser').value = u; $('lPass').value = PASS[r]; $('logOk').click(); } }))),
  el('span', { className: 'mut', textContent: '資料只在這個畫面裡，重新整理就清空。請不要在這裡存正式照片。照片是畫出來的樣張。' }));
$('logOk').disabled = true; $('lWait').textContent = '準備示範資料…';
seed().then(() => { $('logOk').disabled = false; SP.app.start(); }, e => { console.error(e); $('lWait').textContent = '示範資料沒有準備好，請重新整理。'; });
$('gate').hidden = $('gLogin').hidden = false;
}
