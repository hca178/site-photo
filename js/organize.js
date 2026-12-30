// 整理：把照片依定位點、日期彙整，可以篩選和匯出；檢查員的待檢查清單
{
const { $, el, data: D, day, time, dirText, csv, saveFile, two } = SP;
const O = { by: 'point' };
const MANY = 120; let limit = MANY;
const stamp = () => day(Date.now()).replaceAll('-', '');

/** 目前條件下的定位點和照片。 */
function pick() {
  const q = $('q').value.trim().toLowerCase(), plan = $('scope').value, want = $('fStatus').value, a = $('dFrom').value, b = $('dTo').value;
  const points = D.live().filter(p => (!plan || p.plan === plan) && (!q || [D.code(p), p.name, p.item, p.note].join(' ').toLowerCase().includes(q))).sort(D.order), ids = new Set(points.map(p => p.id));
  const dated = D.allShots().filter(x => ids.has(x.pid) && (!a || day(x.at) >= a) && (!b || day(x.at) <= b));
  const shots = dated.filter(x => !want || want === 'none' || SP.viewer.mark(x) === want);
  const map = new Map(); for (const x of shots) map.has(x.pid) ? map.get(x.pid).push(x) : map.set(x.pid, [x]);
  const has = new Set(dated.map(x => x.pid));
  return { points: points.filter(p => want === 'none' ? !has.has(p.id) : (!want && !a && !b) || map.has(p.id)), missing: points.filter(p => !has.has(p.id)).length, shots: want === 'none' ? [] : shots, map };
}
const goto = p => { SP.app.go('map'); SP.map.select(p.id); };
O.draw = () => {
  const keep = $('scope').value; $('scope').replaceChildren(el('option', { value: '', textContent: '全部樓層' }), ...D.plans.map(l => el('option', { value: l.id, textContent: `${l.site} ${l.floor}` }))); $('scope').value = D.plan(keep) ? keep : '';
  for (const b of $('oBy').children) b.setAttribute('aria-pressed', b.dataset.by === O.by);
  const r = pick(), n = m => r.shots.filter(x => SP.viewer.mark(x) === m).length;
  $('sum').replaceChildren(...[['定位點', r.points.length], ['照片', r.shots.length], ['待檢查', n('待檢查')], ['合格', n('合格')], ['需重拍', n('需重拍')], ['沒有照片的點', r.missing]].map(([k, v]) => el('div', {}, el('b', { textContent: v }), el('span', { textContent: k }))));
  $('none').hidden = O.by === 'point' ? r.points.length > 0 : r.shots.length > 0; $('none').textContent = O.by === 'point' ? '沒有符合的定位點。' : '沒有符合的照片。';
  $('byPoint').hidden = O.by !== 'point'; $('byDay').hidden = O.by !== 'day';
  if (O.by === 'point') table(r); else days(r);
};
function table(r) {
  const L = ['編號', '樓層', '位置', '方向', '工項', '最近拍照', '張數', '檢查結果', '備註'];
  $('rows').replaceChildren(...r.points.map(p => {
    const l = D.plan(p.plan), f = r.map.get(p.id) || [], m = f[0] ? SP.viewer.mark(f[0]) : '';
    const cells = [el('button', { textContent: D.code(p), onclick: () => goto(p) }), `${l.site} ${l.floor}`, p.name, dirText(p.dir), p.item, f[0] ? day(f[0].at) : '', f.length ? el('button', { textContent: `${f.length} 張`, onclick: () => SP.viewer.open(f[0], f) }) : '0', m && el('b', { className: 'mark', textContent: m, data: { m } }), p.note];
    return el('tr', {}, ...cells.map((c, i) => el('td', { data: { l: L[i] } }, c || '')));
  }));
}
function days(r) {
  const groups = new Map(), part = r.shots.slice(0, limit); for (const x of part) { const d = day(x.at); groups.has(d) ? groups.get(d).push(x) : groups.set(d, [x]); }
  const total = d => r.shots.filter(x => day(x.at) === d).length;
  $('byDay').replaceChildren(...[...groups].map(([d, xs]) => el('section', {}, el('h3', {}, d, el('small', { textContent: `${total(d)} 張` })), el('div', { className: 'grid' }, ...xs.map(x => SP.viewer.tile(x, r.shots, `${D.code(D.point(x.pid))}　${time(x.at)}`))))),
    ...(r.shots.length > limit ? [el('button', { textContent: `再顯示 ${Math.min(MANY, r.shots.length - limit)} 張`, onclick: () => { limit += MANY; O.draw(); } })] : []));
}
for (const i of ['q', 'scope', 'fStatus', 'dFrom', 'dTo']) $(i).addEventListener('input', () => { limit = MANY; O.draw(); });
$('fBox').open = innerWidth > 700; // 手機先收起來，結果才看得到
$('oBy').onclick = e => { const by = e.target.dataset.by; if (by) { O.by = by; limit = MANY; O.draw(); } };
const range = (from, to) => { $('dFrom').value = from; $('dTo').value = to; limit = MANY; O.draw(); };
$('rToday').onclick = () => { const d = day(Date.now()); range(d, d); };
$('rMonth').onclick = () => { const d = new Date(); range(`${d.getFullYear()}-${two(d.getMonth() + 1)}-01`, day(d)); };
$('rAll').onclick = () => { $('q').value = $('scope').value = $('fStatus').value = ''; range('', ''); };
$('csvP').onclick = () => { const r = pick(); saveFile(`定位點整理_${stamp()}.csv`, csv([['編號', '基地', '樓層', '位置名稱', '拍照方向（度）', '圖面 X', '圖面 Y', '工項', '最近拍照日期', '照片數', '合格', '需重拍', '最近檢查結果', '備註'], ...r.points.map(p => { const l = D.plan(p.plan), f = r.map.get(p.id) || []; return [D.code(p), l.site, l.floor, p.name, p.dir, p.x.toFixed(3), p.y.toFixed(3), p.item, f[0] ? day(f[0].at) : '', f.length, f.filter(x => x.status === '合格').length, f.filter(x => x.status === '需重拍').length, f[0] ? SP.viewer.mark(f[0]) : '', p.note]; })])); };
$('csvS').onclick = () => { const r = pick(); saveFile(`照片清單_${stamp()}.csv`, csv([['拍照日期', '時間', '編號', '基地', '樓層', '位置名稱', '工項', '拍照人', '說明', '檢查結果', '檢查意見', '檢查員', '檢查日期'], ...r.shots.map(x => { const p = D.point(x.pid), l = D.plan(p.plan); return [day(x.at), time(x.at), D.code(p), l.site, l.floor, p.name, p.item, x.by, x.note, SP.viewer.mark(x), x.comment, x.reviewer, x.reviewAt ? day(x.reviewAt) : '']; })])); };

// ---- 待檢查 ----
const todo = () => { const ok = new Set(D.live().map(p => p.id)); return D.photos.filter(x => !x.status && ok.has(x.pid)).sort((a, b) => a.at - b.at); };
O.todo = todo;
O.drawTodo = () => {
  const all = todo(); $('tHead').textContent = all.length ? `${all.length} 張照片等您檢查` : '目前沒有待檢查的照片';
  $('tSub').textContent = all.length ? '從最早的開始。點照片放大，判定後會自動跳到下一張。' : '現場上傳新照片後會出現在這裡。';
  const by = new Map(); for (const x of all.slice(0, MANY)) { const l = D.plan(D.point(x.pid).plan); by.has(l) ? by.get(l).push(x) : by.set(l, [x]); }
  $('tList').replaceChildren(...[...by].sort((a, b) => a[0].order - b[0].order).map(([l, xs]) => el('section', {}, el('h3', {}, `${l.site} ${l.floor}`, el('small', { textContent: `${xs.length} 張` })), el('div', { className: 'grid' }, ...xs.map(x => SP.viewer.tile(x, all, `${D.code(D.point(x.pid))}　${day(x.at).slice(5)}`))))));
};
SP.organize = O;
}
