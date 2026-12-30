// 平面圖：縮放、定位點、編輯
{
const { $, el, data: D, dirText, DIRS, toast, day } = SP;
const map = $('map'), img = $('img'), box = $('pins');
const M = { plan: null, sel: null, mode: 'shoot' };
const cam = { x: 0, y: 0, s: 1 };
let shown = '', labelKey = '', labelFrame = 0;

const plan = () => D.plan(M.plan);
const here = () => D.live().filter(p => p.plan === M.plan).sort((a, b) => a.n - b.n);
const at = p => { const l = plan(); return [cam.x + p.x * l.w * cam.s, cam.y + p.y * l.h * cam.s]; };
const mid = (v, lo, hi) => lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v));

// ---- 鏡頭 ----
function fit() { const l = plan(); if (!l || !map.clientWidth) return; const W = map.clientWidth, H = map.clientHeight - 64; cam.s = Math.min(W / l.w, H / l.h); cam.x = (W - l.w * cam.s) / 2; cam.y = Math.max(0, (H - l.h * cam.s) / 2); place(); }
function zoom(k, cx = map.clientWidth / 2, cy = map.clientHeight / 2) {
  const l = plan(); if (!l) return;
  const min = Math.min(map.clientWidth / l.w, map.clientHeight / l.h) * .6, s = Math.min(3, Math.max(min, cam.s * k)); k = s / cam.s;
  cam.x = cx - (cx - cam.x) * k; cam.y = cy - (cy - cam.y) * k; cam.s = s; place();
}
function place() {
  const l = plan(); if (!l) return;
  const W = map.clientWidth, H = map.clientHeight;
  cam.x = mid(cam.x, W * .4 - l.w * cam.s, W * .6); cam.y = mid(cam.y, H * .4 - l.h * cam.s, H * .6);
  img.style.transform = `translate(${cam.x}px,${cam.y}px) scale(${cam.s})`;
  for (const e of box.children) { const p = D.point(e.dataset.id); if (!p) continue; const [x, y] = at(p); e.style.transform = `translate(${x}px,${y}px)`; e.querySelector('g').setAttribute('transform', `rotate(${p.dir} 50 50)`); }
  const p = editing(), k = $('knob'); k.hidden = !p;
  if (p) { const [x, y] = knobAt(p); k.style.transform = `translate(${x}px,${y}px)`; }
  labelFrame ||= requestAnimationFrame(() => { labelFrame = 0; labels(); });
}
const editing = () => { const p = M.mode === 'edit' && D.point(M.sel); return p && p.plan === M.plan && !p.deleted ? p : null; };
const knobAt = p => { const [x, y] = at(p), a = p.dir * Math.PI / 180; return [x + Math.sin(a) * 72, y - Math.cos(a) * 72]; };

/** 編號牌放在上下左右中最不會蓋到東西的一邊，而且避開箭頭方向。 */
function labels() {
  if (!plan() || map.hidden) return;
  const W = map.clientWidth, H = map.clientHeight, LH = 22, taken = [];
  const pins = [...box.children].map(e => { const p = D.point(e.dataset.id); return p && { e, p, xy: at(p) }; }).filter(Boolean);
  const key = [cam.s.toFixed(4), W, H, M.mode, M.sel, ...pins.map(({ e, p }) => e.dataset.w + [p.x, p.y, p.dir])].join('|');
  if (key === labelKey) return; labelKey = key;
  for (const { xy: [x, y] } of pins) taken.push([x - 14, y - 14, 28, 28]);
  if (editing()) { const [x, y] = knobAt(editing()); taken.push([x - 22, y - 22, 44, 44]); }
  for (const c of [$('zoom'), $('modes')]) taken.push([c.offsetLeft, c.offsetTop, c.offsetWidth, c.offsetHeight]);
  for (const { e } of pins) if (!+e.dataset.w) e.dataset.w = e.querySelector('span').offsetWidth;
  const gap = (a, b) => Math.abs((a - b + 540) % 360 - 180), over = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
  for (const { e, p, xy: [x, y] } of pins) {
    const w = +e.dataset.w || 60, all = [['', x - w / 2, y + 15, 180], ['up', x - w / 2, y - 35, 0], ['rt', x + 22, y - 10, 90], ['lf', x - 22 - w, y - 10, 270]];
    const free = all.filter(s => gap(p.dir, s[3]) >= (s[3] % 180 ? 65 : 75)), sides = free.length ? free : all;
    const cost = ([side, lx, ly]) => taken.reduce((c, [tx, ty, tw, th]) => c + over(lx, lx + w, tx, tx + tw) * over(ly, ly + LH, ty, ty + th), 0) + w * LH - over(lx, lx + w, 0, W) * over(ly, ly + LH, 0, H) + (side === (e.dataset.side || '') ? 0 : .5);
    const best = sides.map(s => [cost(s), s]).sort((a, b) => a[0] - b[0])[0][1];
    e.dataset.side = best[0]; taken.push([best[1], best[2], w, LH]);
  }
}

// ---- 畫面 ----
const PIN = '<svg viewBox="0 0 100 100" aria-hidden="true"><g><path class="cone" d="M50 50L29.2 14A41.6 41.6 0 0 1 70.8 14Z"/><path d="M50 50V14" stroke="currentColor" stroke-width="5"/><path d="M50 0L40 18h20z" fill="currentColor"/></g><circle cx="50" cy="50" r="13" fill="currentColor" stroke="var(--bg)" stroke-width="2.5"/><path class="tick" d="M44 50l4.5 4.5L57 46" fill="none" stroke="var(--bg)" stroke-width="3"/><path class="bang" d="M50 42.5v9M50 55v2.5" stroke="var(--bg)" stroke-width="3.6"/></svg><span></span>';
const SAY = { none: '還沒有照片', old: '今天還沒拍', today: '今天已拍', redo: '需重拍' };
M.draw = () => {
  if (!plan()) M.plan = D.plans[0]?.id ?? null;
  const l = plan(), admin = D.can(['admin']); if (!admin) M.mode = 'shoot';
  $('floors').replaceChildren(...D.plans.map(p => { const b = el('button', { textContent: p.site + ' ' + p.floor, onclick: () => { M.plan = p.id; M.sel = null; M.draw(); } }); b.setAttribute('aria-pressed', p.id === M.plan); return b; }));
  $('mEdit').hidden = $('mShoot').hidden = !admin; $('mShoot').setAttribute('aria-pressed', M.mode === 'shoot'); $('mEdit').setAttribute('aria-pressed', M.mode === 'edit');
  img.hidden = !l; $('zoom').hidden = !l;
  const list = here(), old = new Map([...box.children].map(e => [e.dataset.id, e])), byPoint = Map.groupBy ? Map.groupBy(D.allShots(), x => x.pid) : D.allShots().reduce((m, x) => m.set(x.pid, [...m.get(x.pid) || [], x]), new Map());
  const count = { none: 0, old: 0, today: 0, redo: 0 };
  for (const p of list) {
    let e = old.get(p.id); old.delete(p.id);
    if (!e) { e = el('button', { className: 'pin', innerHTML: PIN, data: { id: p.id } }); box.append(e); }
    const s = D.state(byPoint.get(p.id) || []), t = D.code(p), tag = e.querySelector('span'); count[s]++;
    e.dataset.state = s; e.classList.toggle('sel', p.id === M.sel);
    if (tag.textContent !== t) { tag.textContent = t; delete e.dataset.w; labelKey = ''; }
    e.setAttribute('aria-label', `${t} ${p.name}，朝${dirText(p.dir)}，${SAY[s]}`);
  }
  old.forEach(e => e.remove());
  $('stat').textContent = !l ? '' : list.length ? `今天已拍 ${count.today}／${list.length}` + (count.redo ? `，需重拍 ${count.redo}` : '') : admin ? (M.mode === 'edit' ? '點圖面任何位置新增定位點' : '按「編輯定位點」新增') : '這層還沒有定位點';
  if (l) {
    const v = l.id + l.file;
    if (shown !== v) { shown = v; img.removeAttribute('src'); img.width = l.w; img.height = l.h; img.alt = l.site + l.floor + '平面圖'; D.image('plan', l).then(u => { if (shown === v) img.src = u; }, () => { if (shown === v) { shown = ''; toast('平面圖還讀不到，連上網路後會再試。'); } }); fit(); } else place();
  }
  sheet();
};
M.select = id => { const p = D.point(id); M.sel = id; if (p) M.plan = p.plan; M.draw(); reveal(); };
M.resize = () => { if (map.clientWidth) place(); };
M.busy = () => !!(g?.was && moved) || !!typing || !!typingT;
/** 面板打開時，把選到的點移到看得見的地方。 */
function reveal() {
  const p = D.point(M.sel); if (!p || !plan() || $('sheet').hidden) return;
  const m = map.getBoundingClientRect(), s = $('sheet').getBoundingClientRect(), H = s.width >= m.width - 2 ? s.top - m.top : m.height, [x, y] = at(p);
  cam.x += mid(x, 90, m.width - 120) - x; cam.y += mid(y, 100, H - 100) - y; place();
}

// ---- 手勢 ----
const fingers = new Map(); let g = null, moved = false;
const local = e => { const r = map.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
const snap = d => { const n = Math.round(d / 45) * 45 % 360; return Math.abs((d - n + 540) % 360 - 180) <= 5 ? n : d; };
map.addEventListener('pointerdown', e => {
  if (e.target.closest('#zoom,#modes')) return;
  fingers.set(e.pointerId, local(e));
  if (fingers.size > 1) { if (g?.was) Object.assign(D.point(g.id), g.was); g = { kind: 'pinch' }; moved = true; return; }
  moved = false; const pin = e.target.closest('.pin');
  g = { kind: e.target.closest('#knob') ? 'turn' : pin && M.mode === 'edit' ? 'move' : 'pan', id: pin ? pin.dataset.id : M.sel, at: local(e) };
  const p = D.point(g.id); if (p && g.kind !== 'pan') g.was = { x: p.x, y: p.y, dir: p.dir };
});
addEventListener('pointermove', e => {
  if (!g || !fingers.has(e.pointerId)) return;
  const a = fingers.get(e.pointerId), b = local(e);
  if (!moved) { if (Math.hypot(b[0] - g.at[0], b[1] - g.at[1]) < 8) return; moved = true; }
  fingers.set(e.pointerId, b);
  if (g.kind === 'pinch') {
    const o = [...fingers].find(([i]) => i !== e.pointerId)?.[1]; if (!o) return;
    const far = p => Math.hypot(p[0] - o[0], p[1] - o[1]);
    cam.x += (b[0] - a[0]) / 2; cam.y += (b[1] - a[1]) / 2; zoom(far(b) / Math.max(1, far(a)), (b[0] + o[0]) / 2, (b[1] + o[1]) / 2); return;
  }
  const l = plan(), p = D.point(g.id); if (!l) return;
  if (g.kind === 'pan') { cam.x += b[0] - a[0]; cam.y += b[1] - a[1]; }
  else if (p && g.kind === 'move') { p.x = mid(p.x + (b[0] - a[0]) / (l.w * cam.s), 0, 1); p.y = mid(p.y + (b[1] - a[1]) / (l.h * cam.s), 0, 1); }
  else if (p) { const [x, y] = at(p); p.dir = snap((Math.round(Math.atan2(b[0] - x, y - b[1]) * 36 / Math.PI) * 5 + 360) % 360); fill(p); }
  place();
});
function lift(e) {
  if (!fingers.delete(e.pointerId)) return;
  const h = g; if (!fingers.size) g = null;
  if (!moved || !h?.was || h.kind === 'pinch') return;
  const p = D.point(h.id); if (!p) return;
  M.sel = p.id; D.savePoints([p]); M.draw();
  if (h.kind === 'move') toast('已移動 ' + D.code(p), () => { Object.assign(p, h.was); D.savePoints([p]); M.draw(); });
}
addEventListener('pointerup', lift); addEventListener('pointercancel', lift);
map.addEventListener('click', e => {
  if (e.target.closest('#zoom,#modes,#knob')) return;
  if (moved && e.detail) { moved = false; return; }
  const pin = e.target.closest('.pin');
  if (pin) { M.select(pin.dataset.id); if (M.mode === 'shoot' && D.can(['field', 'admin'])) SP.camera.shoot(D.point(M.sel)); return; } // 使用端、管理員點一下就開相機；檢查員只看照片
  if (M.mode !== 'edit' || !plan()) { M.sel = null; M.draw(); return; }
  const [x, y] = local(e), l = plan(), fx = (x - cam.x) / (l.w * cam.s), fy = (y - cam.y) / (l.h * cam.s); if (fx < 0 || fy < 0 || fx > 1 || fy > 1) return;
  const p = { id: SP.uid(), plan: l.id, n: Math.max(0, ...D.points.filter(q => q.plan === l.id).map(q => q.n)) + 1, name: '', x: fx, y: fy, dir: 0, item: '', note: '', deleted: false };
  D.savePoints([p]); M.select(p.id);
});
map.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * .0015), ...local(e)); }, { passive: false });
const sizeWatch = new ResizeObserver(M.resize); sizeWatch.observe(map);
$('zi').onclick = () => zoom(1.5); $('zo').onclick = () => zoom(1 / 1.5); $('zf').onclick = fit;
const setMode = m => { flushTyping(); M.mode = m; M.draw(); if (M.sel) reveal(); };
$('mShoot').onclick = $('sDone').onclick = () => setMode('shoot'); $('mEdit').onclick = $('sEdit').onclick = () => setMode('edit');

// ---- 定位點面板 ----
const FIELDS = { fName: 'name', fItem: 'item', fNote: 'note' };
let typing = null, typingT = 0, dirUndo = null;
function fill(p) {
  for (const i in FIELDS) if (document.activeElement !== $(i) || typing !== p.id) $(i).value = p[FIELDS[i]];
  $('fDir').value = p.dir; $('fDir').setAttribute('aria-valuetext', dirText(p.dir)); $('dTxt').textContent = dirText(p.dir);
  for (const b of $('dirs').children) b.setAttribute('aria-pressed', +b.dataset.d === p.dir);
  $('sWhere').textContent = [p.name || '尚未命名', '朝' + dirText(p.dir), p.item, p.note].filter(Boolean).join('，');
}
function sheet() {
  const p = D.point(M.sel), s = $('sheet'); s.hidden = !p || p.deleted; if (s.hidden) return;
  const edit = M.mode === 'edit', shots = D.shots(p.id), last = shots[0];
  $('sNum').textContent = D.code(p); $('form').hidden = $('sDone').hidden = !edit; $('sEdit').hidden = edit || !D.can(['admin']); $('sShoot').hidden = !D.can(['field', 'admin']) || edit;
  $('sRedo').hidden = last?.status !== '需重拍'; $('sRedo').textContent = last?.status === '需重拍' ? `需重拍：${last.comment}（${last.reviewer}）` : '';
  fill(p); $('pics').replaceChildren(...(shots.length ? shots.slice(0, 30).map(x => SP.viewer.tile(x, shots)) : [el('p', { className: 'mut', textContent: '這個點還沒有照片。' })]));
}
function flushTyping() { clearTimeout(typingT); typingT = 0; const p = typing && D.point(typing); typing = null; if (p) { D.savePoints([p]); M.draw(); } }
function typed(p) { if (typing && typing !== p.id) flushTyping(); typing = p.id; clearTimeout(typingT); typingT = setTimeout(flushTyping, 900); }
for (const i in FIELDS) { $(i).addEventListener('input', () => { const p = D.point(M.sel); if (!p) return; p[FIELDS[i]] = $(i).value; typed(p); fill(p); }); $(i).addEventListener('change', flushTyping); }
$('fDir').addEventListener('input', () => { const p = D.point(M.sel); if (!p) return; p.dir = +$('fDir').value; typed(p); fill(p); place(); });
$('dirs').replaceChildren(...DIRS.map((t, i) => el('button', { type: 'button', textContent: '↑↗→↘↓↙←↖'[i], data: { d: i * 45 }, attrs: { 'aria-label': '朝' + t }, onclick: () => {
  const p = D.point(M.sel); if (!p || p.dir === i * 45) return;
  if (dirUndo?.id !== p.id || Date.now() - dirUndo.t > 8000) dirUndo = { id: p.id, was: p.dir };
  dirUndo.t = Date.now(); const { was } = dirUndo; p.dir = i * 45; D.savePoints([p]); M.draw();
  toast(`${D.code(p)} 改成朝${dirText(p.dir)}`, () => { dirUndo = null; p.dir = was; D.savePoints([p]); M.draw(); });
} })));
$('sX').onclick = () => { flushTyping(); M.sel = null; M.draw(); };
$('sShoot').onclick = () => SP.camera.shoot(D.point(M.sel));
$('fDel').onclick = () => { const p = D.point(M.sel); flushTyping(); p.deleted = true; D.savePoints([p]); M.sel = null; M.draw(); toast('已刪除 ' + D.code(p), () => { const q = D.point(p.id) || p; q.deleted = false; D.savePoints([q]); M.select(q.id); }); };
document.fonts?.ready.then(() => { for (const e of box.children) delete e.dataset.w; labelKey = ''; place(); });
SP.map = M;
}
