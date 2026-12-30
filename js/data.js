// 資料：後台同步、離線暫存、照片上傳佇列、圖片快取
{
const { api, day, toast, fromB64, toB64 } = SP;

// ---- 手機裡的暫存（IndexedDB；不能用時只留在記憶體） ----
let dbP = null; const mem = { kv: new Map(), queue: new Map(), img: new Map() };
const open = () => dbP ||= new Promise((ok, no) => {
  const o = indexedDB.open(SP.config.demo ? 'site-photo-2-demo' : 'site-photo-2', 1);
  o.onupgradeneeded = () => ['kv', 'queue', 'img'].forEach(s => o.result.createObjectStore(s));
  o.onsuccess = () => { const d = o.result; d.onclose = d.onversionchange = () => { d.close(); dbP = null; }; ok(d); }; o.onerror = () => no(o.error);
});
/** iPhone 切到相機時可能切斷資料庫連線，斷了就重開再試一次。 */
async function tx(...a) { try { return await txOnce(...a); } catch (e) { if (e?.name === 'QuotaExceededError') throw e; dbP = null; return txOnce(...a); } }
async function txOnce(store, mode, f) { const d = await open(); return new Promise((ok, no) => { const t = d.transaction(store, mode), r = f(t.objectStore(store)); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); }); }
const box = s => ({
  async get(k) { try { return await tx(s, 'readonly', o => o.get(k)) ?? mem[s].get(k); } catch { return mem[s].get(k); } },
  async all() { try { const a = await tx(s, 'readonly', o => o.getAll()); return [...a, ...[...mem[s].values()].filter(x => !a.some(y => y.id === x.id))]; } catch { return [...mem[s].values()]; } },
  async put(k, v) { try { await tx(s, 'readwrite', o => o.put(v, k)); return true; } catch { mem[s].set(k, v); return false; } },
  async del(k) { mem[s].delete(k); try { await tx(s, 'readwrite', o => o.delete(k)); } catch { /* 沒有就算了 */ } },
  async clear() { mem[s].clear(); try { await tx(s, 'readwrite', o => o.clear()); } catch { /* 同上 */ } },
});
const kv = box('kv'), queueBox = box('queue'), imgBox = box('img');

const EMPTY = { rev: '', settings: { sites: {}, sep: '-', digits: 2 }, plans: [], points: [], photos: [] };
const D = {
  ...structuredClone(EMPTY), queue: [], loaded: false, offline: false, onChange() {},
  me: () => api.session.user,
  can: r => r.includes(api.session?.user.role),

  // ---- 查詢 ----
  plan: id => D.plans.find(l => l.id === id),
  point: id => D.points.find(p => p.id === id),
  live: () => D.points.filter(p => !p.deleted && D.plan(p.plan)),
  code(p) { const l = p && D.plan(p.plan), s = D.settings; return l ? [s.sites[l.site] || l.site, l.floor, String(p.n).padStart(s.digits, '0')].join(s.sep) : ''; },
  /** 一個定位點的照片，新的在前；還沒上傳的也算。 */
  shots: pid => D.allShots().filter(x => x.pid === pid),
  allShots() { const done = new Set(D.photos.map(x => x.id)); return [...D.queue.filter(q => !done.has(q.id)).map(q => ({ ...q, wait: true, by: D.me().name, uid: q.uid, status: '', comment: '' })), ...D.photos].sort((a, b) => b.at - a.at); },
  /** 定位點目前的狀況，看最新一張。 */
  state(shots) { const x = shots[0]; return !x ? 'none' : x.status === '需重拍' ? 'redo' : day(x.at) === day(Date.now()) ? 'today' : 'old'; },
  order: (a, b) => D.code(a).localeCompare(D.code(b), 'en', { numeric: true }),

  // ---- 同步 ----
  async load() {
    navigator.storage?.persist?.().catch(() => {});
    D.queue = (await queueBox.all()).filter(q => q.uid === D.me().id);
    const s = await kv.get('snap'); if (s && s.uid === D.me().id) { take(s.data); D.loaded = true; }
  },
  async sync() {
    if (!api.session) return;
    if (syncing) { again = true; return syncing; }
    return syncing = (async () => {
      do {
        again = false; const seq = writes, t = api.session?.t; if (!t) return;
        const r = await api.call('sync', { rev: D.rev }).catch(e => { if (api.session?.t === t) throw e; }); // 前一個人的錯誤不算到下一個人頭上
        if (api.session?.t !== t) { again = !!api.session; continue; } // 等待期間登出或換人了
        if (seq !== writes || pending || SP.map?.busy()) { again = seq !== writes; continue; } // 等待期間有修改，不要用舊資料蓋掉
        D.offline = false; D.loaded = true;
        const old = JSON.stringify(api.session.user); api.setSession({ t, user: r.user }); if (old !== JSON.stringify(r.user)) SP.app.roleChanged();
        if (!r.same) { take(r); kv.put('snap', { uid: D.me().id, data: { rev: r.rev, settings: r.settings, plans: r.plans, points: r.points, photos: r.photos } }); }
      } while (again);
    })().catch(e => { if (e.code === 'offline') D.offline = true; throw e; }).finally(() => { syncing = null; D.onChange(); });
  },
  /** 送出修改。畫面先改，失敗時重新讀回後台的內容。 */
  async write(a, data, wait) {
    writes++; pending++;
    try { return await api.call(a, data, wait); }
    catch (e) { D.rev = ''; throw e; }
    finally { pending--; writes++; if (!pending) D.sync().catch(() => {}); }
  },
  savePoints(list) { const fresh = []; for (const p of list) { const i = D.points.findIndex(x => x.id === p.id); if (i < 0) { D.points.push(p); fresh.push(p.id); } else D.points[i] = p; } return D.write('pointSave', { points: list }).then(() => true, e => { D.points = D.points.filter(p => !fresh.includes(p.id)); D.onChange(); toast('定位點沒有存到。' + (e.msg || '請再試一次。')); return false; }); }, // 沒存成功的新點要拿掉，不然拍了照片會傳不上去

  // ---- 上傳佇列 ----
  async enqueue(q) {
    q = { ...q, id: SP.uid(), uid: q.uid || D.me().id }; const mine = q.uid === api.session?.user.id; if (mine) D.queue.push(q);
    const kept = await queueBox.put(q.id, q); if (!mine) return kept; D.onChange();
    if (!kept) toast('手機無法暫存，上傳完成前請不要關閉。');
    D.flush();
  },
  /** 暫存失敗、只留在記憶體的照片，再試著存進手機。 */
  async rescue() { for (const [id, q] of mem.queue) { if (await queueBox.put(id, q)) mem.queue.delete(id); } },
  async flush(say) {
    if (flushing || !api.session || !D.queue.length) return; flushing = true; D.rescue();
    const owner = D.me().id; let n = 0, err, bad;
    for (const q of [...D.queue]) {
      if (q.err && !say || !D.queue.some(x => x.id === q.id)) continue;
      try {
        await api.call('photoAdd', { id: q.id, pid: q.pid, at: q.at, note: q.note, full: await toB64(q.blob), thumb: await toB64(q.thumb) }, 180000);
        if (api.session?.user.id === owner && !D.queue.some(x => x.id === q.id)) { await api.call('photoDelete', { id: q.id }); continue; } // 上傳途中使用者按了刪除
        writes++; await imgBox.put('thumb/' + q.id, q.thumb);
        if (api.session?.user.id !== owner) { await queueBox.del(q.id); break; }
        if (!D.photos.some(x => x.id === q.id)) D.photos.push({ id: q.id, pid: q.pid, at: q.at, note: q.note, by: D.me().name, uid: owner, upAt: Date.now(), status: '', comment: '', reviewer: '', reviewAt: 0 });
        D.queue = D.queue.filter(x => x.id !== q.id); await queueBox.del(q.id); n++; D.onChange();
      } catch (e) {
        if (e.code === 'gone' || e.code === 'bad' || e.code === 'forbidden') { q.err = e.msg; await queueBox.put(q.id, q); bad = e; continue; } // 這張有問題，不要擋住後面的
        err = e; break;
      }
    }
    flushing = false; if (!api.session) return;
    if (bad) toast('有照片沒有上傳：' + bad.msg); else if (err) { if (err.code !== 'login') toast('還沒上傳成功，照片先留在手機。'); } else if (n) toast(n === 1 ? '照片已上傳' : `${n} 張照片已上傳`);
    D.onChange(); if (n) D.sync().catch(() => {});
    if (!err && !bad && D.queue.some(q => !q.err)) D.flush();
  },
  async dropQueued(id) { D.queue = D.queue.filter(q => q.id !== id); await queueBox.del(id); D.onChange(); },

  // ---- 圖片 ----
  /** kind: plan、thumb、full。回傳可以放進 img 的網址。 */
  image(kind, x) {
    if (x.wait) { const q = D.queue.find(q => q.id === x.id); if (q) return hold('wait/' + kind + x.id, async () => kind === 'thumb' ? q.thumb : q.blob); }
    const key = kind + '/' + (kind === 'plan' ? x.file : x.id);
    return hold(key, async () => {
      const c = kind !== 'full' && await imgBox.get(key); if (c) return c;
      const b = kind === 'thumb' ? await thumb(x.id) : one((await api.call('images', { kind, ids: [x.id] }, 120000))[x.id]);
      if (kind !== 'full') imgBox.put(key, b);
      return b;
    });
  },
  async blob(kind, x) { return blobs.get(await D.image(kind, x)); },
  paint(img, kind, x) { // 慢的舊要求回來時，不能蓋掉後來要的照片
    const want = img.dataset.want = kind + x.id, mine = f => v => { if (img.dataset.want === want) { f(v); img.classList.remove('loading'); } };
    img.classList.add('loading'); D.image(kind, x).then(mine(u => { img.src = u; }), mine(() => { img.alt = '讀不到照片'; })); return img;
  },

  async forget() { // 登出：清掉這支手機上的資料，只留還沒上傳的照片
    Object.assign(D, structuredClone(EMPTY), { loaded: false, queue: [] }); writes++;
    for (const u of urls.values()) u.then(x => URL.revokeObjectURL(x), () => {}); urls.clear(); blobs.clear();
    await kv.clear(); await imgBox.clear();
  },
};
let syncing = null, again = false, writes = 0, pending = 0, flushing = false;
function take(r) { for (const k of ['rev', 'settings', 'plans', 'points', 'photos']) D[k] = r[k]; D.plans.sort((a, b) => a.order - b.order); }

const urls = new Map(), blobs = new Map(); // 檔案 → 網址、網址 → 內容
function hold(key, get) { let p = urls.get(key); if (!p) { p = get().then(b => { const u = URL.createObjectURL(b); blobs.set(u, b); return u; }); urls.set(key, p); p.catch(() => urls.delete(key)); } return p; }
const one = r => { if (!r) throw { code: 'gone', msg: '讀不到這張圖。' }; return fromB64(r.b64, r.type); };
// 縮圖湊成一批再要，不然每張都要等後台一兩秒
let want = new Map(), wantT;
const thumb = id => new Promise((ok, no) => { want.set(id, [ok, no]); clearTimeout(wantT); wantT = setTimeout(fetchThumbs, 40); });
async function fetchThumbs() {
  const all = [...want]; want = new Map();
  for (let i = 0; i < all.length; i += 12) {
    const part = all.slice(i, i + 12);
    try { const r = await api.call('images', { kind: 'thumb', ids: part.map(x => x[0]) }); for (const [id, [ok, no]] of part) { try { ok(one(r[id])); } catch (e) { no(e); } } }
    catch (e) { part.forEach(x => x[1][1](e)); }
  }
}
SP.data = D;
}
