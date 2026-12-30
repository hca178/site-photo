// 備份檔（zip）：和舊版 App、舊版網頁的備份相同格式，可以互相匯入
{
const { $, data: D, day, toB64, shrink, saveFile } = SP;
const TABLE = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n >>> 0; });
const crc = u => { let c = ~0; for (let i = 0; i < u.length; i++) c = TABLE[(c ^ u[i]) & 255] ^ c >>> 8; return ~c >>> 0; };
async function zip(files) {
  const parts = [], dir = []; let off = 0, size = 0;
  for (const [name, b] of files) {
    const u = new Uint8Array(await b.arrayBuffer()), nm = new TextEncoder().encode(name), h = new DataView(new ArrayBuffer(26));
    [[0, 20], [2, 0x800], [8, 0x21]].forEach(([o, v]) => h.setUint16(o, v, true)); h.setUint32(10, crc(u), true); h.setUint32(14, u.length, true); h.setUint32(18, u.length, true); h.setUint16(22, nm.length, true);
    parts.push(new Uint8Array([80, 75, 3, 4]), h.buffer, nm, b);
    const t = new DataView(new ArrayBuffer(14)); t.setUint32(10, off, true); dir.push(new Uint8Array([80, 75, 1, 2, 20, 0]), h.buffer, t.buffer, nm); size += 46 + nm.length; off += 30 + nm.length + u.length;
  }
  const e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...dir, e.buffer], { type: 'application/zip' });
}
async function unzip(f) {
  const tail = new DataView(await f.slice(-Math.min(f.size, 65557)).arrayBuffer()); let i = tail.byteLength - 22; while (i >= 0 && tail.getUint32(i, true) !== 0x06054b50) i--; if (i < 0) throw new Error('zip');
  const n = tail.getUint16(i + 10, true), at = tail.getUint32(i + 16, true), d = new DataView(await f.slice(at, at + tail.getUint32(i + 12, true)).arrayBuffer()), out = new Map(); let o = 0;
  for (let k = 0; k < n; k++) {
    const m = d.getUint16(o + 10, true), c = d.getUint32(o + 20, true), nl = d.getUint16(o + 28, true), lo = d.getUint32(o + 42, true), name = new TextDecoder().decode(new Uint8Array(d.buffer, o + 46, nl)); o += 46 + nl + d.getUint16(o + 30, true) + d.getUint16(o + 32, true);
    out.set(name, async () => { const h = new DataView(await f.slice(lo, lo + 30).arrayBuffer()), s = lo + 30 + h.getUint16(26, true) + h.getUint16(28, true), b = f.slice(s, s + c); return new Blob([await (m === 8 ? new Response(b.stream().pipeThrough(new DecompressionStream('deflate-raw'))) : b).arrayBuffer()]); });
  }
  return out;
}
const idle = () => { if (D.queue.length) throw { msg: '還有照片沒上傳，請先上傳完再備份。' }; };

async function exportAll(say) {
  idle(); await D.sync(); let i = 0, lost = 0; const files = [['data.json', new Blob([JSON.stringify({ app: 'site-photo', v: 2, settings: D.settings, plans: D.plans.map(({ file, ...l }) => ({ ...l, asset: file, file: '' })), points: D.points, photos: D.photos.map(x => ({ ...x, asset: x.id })) })])]];
  for (const l of D.plans) files.push(['plans/' + l.file, await D.blob('plan', l)]);
  for (const x of D.photos) { say(`整理照片 ${++i}／${D.photos.length}`); try { files.push([`photos/${x.id}.jpg`, await D.blob('full', x)]); } catch (e) { if (e.code === 'offline') throw e; lost++; } }
  const saved = await saveFile(`工地拍照備份_${day(Date.now()).replaceAll('-', '')}.zip`, await zip(files));
  if (!saved) return '備份沒有存檔。';
  return lost ? `備份完成，但有 ${lost} 張照片讀不到，沒有放進備份。` : `備份完成，共 ${D.photos.length} 張照片。`;
}
/** source：{ data, plan(l), photo(x) } — 備份檔和舊版 App 的手機資料都轉成這個樣子。 */
async function importFrom({ data: d, plan, photo }, over, say) {
  if (!d || !Array.isArray(d.plans) || !Array.isArray(d.points) || !Array.isArray(d.photos)) throw { msg: '這不是這個系統的備份檔。' };
  await D.sync(); const old = d.settings || {}, now = D.settings, idMap = new Map();
  const sites = { ...(over ? now : old).sites, ...(over ? old : now).sites }, used = new Set();
  for (const s in sites) { let c = sites[s]; while (used.has(c)) c = c + '2'; used.add(c); sites[s] = c; }
  await D.write('settingsSave', { settings: { ...(over ? { ...now, ...old } : { ...old, ...now }), sites, frames: { ...old.frames, ...now.frames } } });
  let i = 0;
  for (const l of [...d.plans].sort((a, b) => a.order - b.order)) {
    say(`匯入平面圖 ${++i}／${d.plans.length}`);
    // 這層已經有了（不管是不是同一個編號），定位點就接到現有那張
    const same = D.plans.find(x => x.id === l.id) || D.plans.find(x => x.site === l.site && x.floor.toUpperCase() === l.floor.toUpperCase()); idMap.set(l.id, same?.id || l.id); if (same && !over) continue;
    const b = await plan(l); if (!b) throw { msg: `備份檔裡沒有 ${l.site} ${l.floor} 的平面圖。` };
    await D.write('planSave', { plan: { id: same?.id || l.id, site: l.site, floor: l.floor, w: l.w, h: l.h, image: await toB64(b) } }, 180000);
  }
  const pts = d.points.filter(p => idMap.has(p.plan) && (over || !D.point(p.id))).map(p => ({ ...p, plan: idMap.get(p.plan) }));
  for (let k = 0; k < pts.length; k += 100) { say(`匯入定位點 ${k}／${pts.length}`); await D.write('pointSave', { points: pts.slice(k, k + 100) }); }
  await D.sync(); const have = new Set(D.photos.map(x => x.id)), add = d.photos.filter(x => !have.has(x.id) && D.point(x.pid)); let n = 0, lost = 0, bad = 0, why = '';
  for (const x of add) {
    say(`匯入照片 ${n + lost + bad + 1}／${add.length}`); const b = await photo(x); if (!b) { lost++; continue; }
    try {
    const full = b.type === 'image/jpeg' && b.size < 8e6 ? b : await shrink(b, 2560, .9);
    await D.write('photoAdd', { id: x.id, pid: x.pid, at: x.at, note: x.note || '', full: await toB64(full), thumb: await toB64(await shrink(b, 320, .75)), restore: { by: x.by || '舊版匯入', status: x.status || '', comment: x.comment || '', reviewer: x.reviewer || '', reviewAt: x.reviewAt || 0 } }, 180000); n++;
    } catch (e) { if (['offline', 'login', 'busy', 'server'].includes(e.code)) throw e; bad++; why = e.msg || '照片讀不出來。'; } // 一張有問題，不要擋住後面的
  }
  await D.sync(); return `匯入完成：平面圖 ${d.plans.length} 張、定位點 ${pts.length} 個、照片 ${n} 張。` + (lost ? `有 ${lost} 張照片在備份檔裡找不到。` : '') + (bad ? `有 ${bad} 張照片沒有匯入：${why}` : '');
}
async function importZip(file, over, say) {
  let z, data; try { z = await unzip(file); data = JSON.parse(await (await z.get('data.json')()).text()); } catch { throw { msg: '這個檔案讀不出來，請選這個系統匯出的備份檔。' }; }
  if (data.app !== 'site-photo') throw { msg: '這不是這個系統的備份檔。' };
  const take = async n => z.has(n) ? new Blob([await z.get(n)()], { type: /\.jpg$/.test(n) ? 'image/jpeg' : '' }) : null;
  return importFrom({ data, plan: async l => await take('plans/' + l.asset) || await take('planfiles/' + l.id), photo: x => take(`photos/${x.asset}.jpg`) }, over, say);
}

// ---- 舊版 App 存在這支手機裡的資料（只讀，不刪） ----
async function oldPhone() {
  try {
    if (!(await indexedDB.databases?.())?.some(d => d.name === 'site-photos')) return null;
    const db = await new Promise((ok, no) => { const o = indexedDB.open('site-photos'); o.onsuccess = () => ok(o.result); o.onerror = () => no(o.error); });
    const all = s => new Promise((ok, no) => { const t = db.transaction(s), o = t.objectStore(s), k = o.getAllKeys(), v = o.getAll(); t.oncomplete = () => ok(new Map(k.result.map((x, i) => [x, v.result[i]]))); t.onerror = () => no(t.error); });
    const docs = await all('docs'), blobs = await all('blobs'), of = c => [...docs].filter(([k]) => k.startsWith(c + '/')).map(([k, v]) => ({ id: k.slice(c.length + 1), ...v }));
    const data = { settings: docs.get('settings/main'), plans: of('plans'), points: of('points'), photos: of('photos') };
    return data.plans.length ? { data, plan: async l => blobs.get(l.asset), photo: async x => blobs.get(x.asset) } : null;
  } catch { return null; }
}
SP.backup = { exportAll, importZip, importFrom, oldPhone, zip, unzip };
}
