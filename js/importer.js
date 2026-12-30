// 匯入平面圖（PDF 或圖片）。每個基地記一個圖框，之後每層用同一個框裁切，各層才會對齊。
{
const { $, el, data: D, uid, toast, toB64, canvasBlob } = SP;
const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/', OUT_W = 3000, MAX_SIDE = 4800, MAX_AREA = 14e6;
const FULL = { x: 0, y: 0, w: 1, h: 1 };
let cur = null, busy = false, pdfLib = null; // cur：{ kind, doc, page, W, H, bmp, name, guess, frame, src:'site'|'new'|'full', manual }

const loadPdf = () => pdfLib ||= new Promise((ok, no) => {
  const s = el('script', { src: PDFJS + 'pdf.min.js' });
  s.onload = () => { const L = globalThis.pdfjsLib; if (!L) return no(new Error('pdfjs')); L.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js'; ok(L); };
  s.onerror = () => no(new Error('pdfjs')); document.head.append(s);
}).catch(e => { pdfLib = null; throw e; });

// ---- 從檔名猜樓層 ----
const CN = '一二三四五六七八九十';
function number(t) { if (/^\d+$/.test(t)) return +t; const i = t.indexOf('十'); if (i < 0) return CN.indexOf(t) + 1; return (i ? CN.indexOf(t[0]) + 1 : 1) * 10 + (t[i + 1] ? CN.indexOf(t[i + 1]) + 1 : 0); }
function floorOf(name) {
  const s = String(name || '').replace(/\.[^.]+$/, '').toUpperCase().replace(/[＿\s]+/g, '_'), N = '(\\d{1,2}|[一二三四五六七八九十]{1,3})'; let m;
  if (m = s.match(new RegExp('地下' + N + '[層樓]'))) return 'B' + number(m[1]) + 'F';
  if (m = s.match(new RegExp('屋突' + N + '[層樓]'))) return 'R' + number(m[1]) + 'F';
  if (/屋頂|屋突/.test(s)) return 'RF';
  if (m = s.match(/(?:^|[^A-Z0-9])B-?0*(\d{1,2})(F|FL)?(?![0-9A-Z棟])/)) return 'B' + +m[1] + (m[2] ? 'F' : '');
  if (m = s.match(/(?:^|[^A-Z0-9])(R\d?F|PRF|PR\d?F)(?![0-9A-Z])/)) return m[1];
  if (m = s.match(/(?:^|[^A-Z0-9])0*(\d{1,2})(?:F|FL)(?![0-9A-Z])/)) return +m[1] + 'F';
  if (m = s.match(new RegExp(N + '樓'))) return number(m[1]) + 'F';
  return '';
}
/** 同一基地已經寫 B1 就用 B1，寫 B1F 就用 B1F。 */
function likeSite(site, f) {
  const have = D.plans.filter(l => l.site === site).map(l => l.floor), alt = /^B\d+$/i.test(f) ? f + 'F' : /^B\d+F$/i.test(f) ? f.slice(0, -1) : '';
  const same = x => x && have.find(h => h.toUpperCase() === x.toUpperCase()); if (same(f) || same(alt)) return same(f) || same(alt);
  if (alt) { const long = have.filter(x => /^B\d+F$/i.test(x)).length, short = have.filter(x => /^B\d+$/i.test(x)).length; if (long !== short) return long > short ? f.replace(/F?$/i, 'F') : f.replace(/F$/i, ''); }
  return f;
}
const existing = () => { const s = $('iSite').value.trim(), f = $('iFloor').value.trim().toUpperCase(); return D.plans.find(l => l.site === s && l.floor.toUpperCase() === f); };

// ---- 開檔、預覽 ----
function drop() { if (!cur) return; try { cur.task?.cancel(); cur.doc?.destroy(); cur.bmp?.close(); } catch { /* 已經關了 */ } cur = null; }
function hide() { $('iWrap').hidden = $('iTools').hidden = true; $('iInfo').textContent = $('iErr').textContent = ''; }
function open(site = '', floor = '') {
  drop(); hide(); $('iFile').value = ''; $('iPage').replaceChildren(); $('iPageL').hidden = true;
  $('iSite').value = site || D.plans[0]?.site || ''; $('iFloor').value = floor;
  $('sl').replaceChildren(...[...new Set(D.plans.map(l => l.site))].map(s => el('option', { value: s })));
  $('iCopy').replaceChildren(el('option', { value: '', textContent: '不複製' }), ...D.plans.map(l => el('option', { value: l.id, textContent: `${l.site} ${l.floor} 的定位點` })));
  what(); $('imp').showModal();
}
async function choose() {
  const f = $('iFile').files[0], was = cur?.guess; drop(); hide(); $('iPageL').hidden = true; if (was && $('iFloor').value === was) $('iFloor').value = ''; what(); if (!f) return;
  const pdf = /\.pdf$/i.test(f.name) || f.type === 'application/pdf'; let me;
  try {
    if (pdf) {
      $('iInfo').textContent = '讀取 PDF…'; const L = await loadPdf(), doc = await L.getDocument({ data: new Uint8Array(await f.arrayBuffer()), isEvalSupported: false }).promise;
      me = { kind: 'pdf', doc, name: f.name }; $('iPage').replaceChildren(...Array.from({ length: doc.numPages }, (_, i) => el('option', { value: i + 1, textContent: `第 ${i + 1} 頁` }))); $('iPageL').hidden = doc.numPages < 2;
    } else { const b = await createImageBitmap(f); me = { kind: 'img', bmp: b, name: f.name, W: b.width, H: b.height }; }
  } catch (e) {
    $('iInfo').textContent = ''; const m = String(e?.message || '');
    $('iErr').textContent = !pdf ? '這張圖片讀不出來，可能太大或格式不支援，請改用 PNG 或 JPG。' : m === 'pdfjs' || /worker/i.test(m) ? 'PDF 工具載入失敗，請檢查網路後再試一次。' : e?.name === 'PasswordException' ? '這份 PDF 有密碼，請先解除密碼再匯入。' : '這份 PDF 讀不出來，請確認檔案沒有損壞。'; return;
  }
  if ($('iFile').files[0] !== f) { cur = me; drop(); return; }
  cur = me; const fl = floorOf(f.name);
  if (!$('iFloor').value) { if (fl) $('iFloor').value = cur.guess = likeSite($('iSite').value.trim(), fl); else $('iErr').textContent = '檔名看不出樓層，請自己填樓層。'; }
  try { await preview(); } catch { drop(); hide(); $('iErr').textContent = '這一頁讀不出來，請換一頁或換一個檔案。'; }
}
async function preview() {
  const I = cur, c = $('iCan'), x = c.getContext('2d'); if (!I) return;
  const size = (w, h) => { c.width = Math.round(w); c.height = Math.round(h); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); };
  if (I.kind === 'pdf') {
    const page = await I.doc.getPage(+($('iPage').value || 1)); if (cur !== I) return;
    const v = page.getViewport({ scale: 1 }), vv = page.getViewport({ scale: Math.min(1400 / v.width, 1400 / v.height, 4) }); Object.assign(I, { page, W: v.width, H: v.height });
    I.task?.cancel(); size(vv.width, vv.height); const t = I.task = page.render({ canvasContext: x, viewport: vv });
    try { await t.promise; } catch (e) { if (e?.name === 'RenderingCancelledException') return; throw e; } finally { if (I.task === t) I.task = null; }
  } else { const k = Math.min(1, 1400 / Math.max(I.W, I.H)); size(I.W * k, I.H * k); x.drawImage(I.bmp, 0, 0, c.width, c.height); }
  if (cur !== I) return; $('iWrap').hidden = $('iTools').hidden = false; frame();
}

// ---- 圖框 ----
function frame() {
  if (!cur) return; const s = $('iSite').value.trim(), f = (D.settings.frames || {})[s];
  if (cur.src !== 'new' && !cur.manual) { cur.frame = f ? { x: f.x, y: f.y, w: f.w, h: f.h } : { ...FULL }; cur.src = f ? 'site' : 'full'; }
  const odd = f?.W && (Math.abs(f.W - cur.W) > .01 * f.W || Math.abs(f.H - cur.H) > .01 * f.H);
  $('iInfo').textContent = cur.src === 'new' ? `存檔後，${s || '這個基地'} 之後的樓層都會自動用這個框${f ? '（取代原來的框）' : ''}。` : cur.src === 'site' ? `已套用 ${s} 的圖框，各層會對齊。` + (odd ? '這張圖紙的大小和框選那張不同，框可能對不齊，請檢查或重新框選。' : '') : cur.manual === 'all' ? '這次用整張圖，不裁切，也不改這個基地的框。' : '在預覽圖上拖曳，框出要留的範圍（例如柱線外框）。不框就用整張。';
  drawBox(); what();
}
function drawBox() { const f = cur?.frame, b = $('iBox'); b.hidden = !f || f.w >= .999 && f.h >= .999; if (!b.hidden) Object.assign(b.style, { left: f.x * 100 + '%', top: f.y * 100 + '%', width: f.w * 100 + '%', height: f.h * 100 + '%' }); }
{
  const w = $('iWrap'); let a = null; const pt = e => { const r = $('iCan').getBoundingClientRect(), k = v => Math.min(1, Math.max(0, v)); return [k((e.clientX - r.left) / r.width), k((e.clientY - r.top) / r.height)]; };
  w.addEventListener('pointerdown', e => { if (!cur || busy) return; e.preventDefault(); w.setPointerCapture(e.pointerId); a = { at: pt(e), was: { frame: cur.frame, src: cur.src, manual: cur.manual } }; });
  w.addEventListener('pointermove', e => { if (!a || !cur) return; const [x0, y0] = a.at, [x1, y1] = pt(e); if (!a.moved && Math.abs(x1 - x0) < .01 && Math.abs(y1 - y0) < .01) return; a.moved = true; Object.assign(cur, { frame: { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) }, src: 'new', manual: null }); drawBox(); });
  const end = () => { if (a?.moved && cur) { const small = cur.frame.w < .05 || cur.frame.h < .05; if (small) Object.assign(cur, a.was); $('iErr').textContent = small ? '框太小了，請拖曳框出較大的範圍。' : ''; frame(); } a = null; };
  w.addEventListener('pointerup', end); w.addEventListener('pointercancel', end);
}
const whole = manual => { if (!cur) return; Object.assign(cur, { frame: { ...FULL }, src: 'full', manual }); frame(); };
$('iRe').onclick = () => whole('redo'); $('iAll').onclick = () => whole('all');
function what() {
  const l = existing(), s = $('iSite').value.trim(), f = $('iFloor').value.trim(); delete $('iOk').dataset.sure;
  $('iOk').textContent = l ? '更換這層底圖' : '新增這個樓層'; $('iCopyL').hidden = !!l;
  $('iWhat').textContent = l ? `${l.site} ${l.floor} 已經有底圖，會換成這張。定位點留在圖上相同的相對位置，新圖範圍不同時點會偏，換完請檢查。舊圖會留在雲端硬碟的「平面圖」資料夾。` : s && f ? `會新增 ${s} ${f}。` : '';
}
$('iSite').oninput = () => { const f = floorOf(cur?.name); if (f && $('iFloor').value === cur.guess) $('iFloor').value = cur.guess = likeSite($('iSite').value.trim(), f); cur ? frame() : what(); };
$('iFloor').oninput = what; $('iFile').onchange = choose; $('iPage').onchange = () => preview().catch(() => { $('iErr').textContent = '這一頁讀不出來。'; });
$('iX').onclick = () => $('imp').close(); $('imp').addEventListener('close', () => { if (!busy) drop(); }); $('imp').addEventListener('cancel', e => { if (busy) e.preventDefault(); });

// ---- 存檔 ----
async function render(I) {
  const f = I.frame, w = f.w * I.W, h = f.h * I.H, k = Math.min(I.kind === 'img' ? 1 : Infinity, OUT_W / w, MAX_SIDE / w, MAX_SIDE / h, Math.sqrt(MAX_AREA / (w * h)));
  const c = el('canvas', { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) }), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  if (I.kind === 'pdf') await I.page.render({ canvasContext: x, viewport: I.page.getViewport({ scale: k, offsetX: -f.x * I.W * k, offsetY: -f.y * I.H * k }) }).promise;
  else x.drawImage(I.bmp, f.x * I.W, f.y * I.H, w, h, 0, 0, c.width, c.height);
  const out = { w: c.width, h: c.height, blob: await canvasBlob(c, 'image/png') }; c.width = c.height = 0; return out;
}
const lock = on => { busy = on; for (const i of ['iFile', 'iSite', 'iFloor', 'iPage', 'iCopy', 'iRe', 'iAll', 'iX', 'iOk']) $(i).disabled = on; };
$('iOk').onclick = async () => {
  const site = $('iSite').value.trim(), floor = $('iFloor').value.trim(), I = cur, old = existing(), say = t => { $('iErr').textContent = t; };
  if (!I?.W) return say('請先選一個圖面檔。'); if (!site || !floor) return say('請填基地和樓層。');
  if (old && !$('iOk').dataset.sure) { $('iOk').dataset.sure = 1; $('iOk').textContent = '再按一次，確定更換'; return; }
  const copy = $('iCopy').value; lock(true); say('');
  try {
    $('iInfo').textContent = '轉成 PNG…'; const p = await render(I), id = old?.id || uid(), image = await toB64(p.blob);
    const s = structuredClone(D.settings);
    if (!s.sites[site]) { const used = Object.values(s.sites); s.sites[site] = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].find(c => !used.includes(c)) || site.slice(0, 10); }
    if (I.src === 'new') (s.frames ||= {})[site] = { ...I.frame, ar: I.W / I.H, W: I.W, H: I.H };
    const pts = old ? [] : D.live().filter(x => x.plan === copy).map(x => ({ ...x, id: uid(), plan: id }));
    $('iInfo').textContent = '上傳中…';
    if (JSON.stringify(s) !== JSON.stringify(D.settings)) await D.write('settingsSave', { settings: s });
    await D.write('planSave', { plan: { id, site, floor: old?.floor || floor, w: p.w, h: p.h, image }, points: pts }, 180000);
    await D.sync(); lock(false); $('imp').close(); SP.map.plan = id; SP.map.sel = null; SP.app.go('map');
    toast(old ? `已更換 ${old.site} ${old.floor} 的底圖，請檢查定位點的位置。` : `已新增 ${site} ${floor}` + (pts.length ? `，複製了 ${pts.length} 個定位點，請檢查位置。` : ''), old && (() => D.write('planSave', { plan: { id, undo: true } }).then(() => toast('已換回原來的底圖。'), e => toast(e.msg))));
  } catch (e) { lock(false); $('iInfo').textContent = ''; say(e.msg || '沒有存成功，請再試一次。'); }
};
SP.importer = { open, floorOf, likeSite };
}
