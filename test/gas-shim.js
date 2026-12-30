// Apps Script 服務的替身，讓 server/Code.gs 原封不動地在電腦（測試）和瀏覽器（示範版）執行。
// 資料只在記憶體裡，重新整理就清空。
(function (G) {
  // ---- SHA-256 / HMAC（同步版，Code.gs 需要） ----
  const K = []; { let n = 2; while (K.length < 64) { let p = true; for (let i = 2; i * i <= n; i++) if (n % i === 0) { p = false; break; } if (p) K.push((Math.cbrt(n) % 1) * 2 ** 32 | 0); n++; } }
  const utf8 = s => typeof s === 'string' ? new TextEncoder().encode(s) : Uint8Array.from(s, b => b & 255);
  function sha(m) {
    const h = [2, 3, 5, 7, 11, 13, 17, 19].map(p => (Math.sqrt(p) % 1) * 2 ** 32 | 0), len = m.length, b = new Uint8Array(((len + 8 >> 6) + 1) * 64), dv = new DataView(b.buffer);
    b.set(m); b[len] = 128; dv.setUint32(b.length - 4, len * 8 >>> 0); dv.setUint32(b.length - 8, Math.floor(len / 2 ** 29));
    const w = new Int32Array(64), r = (x, n) => x >>> n | x << 32 - n;
    for (let o = 0; o < b.length; o += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getInt32(o + i * 4);
      for (let i = 16; i < 64; i++) w[i] = w[i - 16] + (r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ w[i - 15] >>> 3) + w[i - 7] + (r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ w[i - 2] >>> 10);
      let [A, B, C, D, E, F, g, H] = h;
      for (let i = 0; i < 64; i++) { const t = H + (r(E, 6) ^ r(E, 11) ^ r(E, 25)) + (E & F ^ ~E & g) + K[i] + w[i] | 0, u = (r(A, 2) ^ r(A, 13) ^ r(A, 22)) + (A & B ^ A & C ^ B & C) | 0; H = g; g = F; F = E; E = D + t | 0; D = C; C = B; B = A; A = t + u | 0; }
      [A, B, C, D, E, F, g, H].forEach((v, i) => { h[i] = h[i] + v | 0; });
    }
    const out = new Uint8Array(32), od = new DataView(out.buffer); h.forEach((v, i) => od.setInt32(i * 4, v)); return out;
  }
  const signed = u => Array.from(u, b => b > 127 ? b - 256 : b);
  function hmac(msg, key) {
    let k = utf8(key); if (k.length > 64) k = sha(k); const pad = x => { const p = new Uint8Array(64).fill(x); k.forEach((b, i) => { p[i] ^= b; }); return p; }, cat = (a, b) => { const c = new Uint8Array(a.length + b.length); c.set(a); c.set(b, a.length); return c; };
    return sha(cat(pad(0x5c), sha(cat(pad(0x36), utf8(msg)))));
  }
  const rnd = () => { const a = new Uint8Array(16); G.crypto.getRandomValues(a); a[6] = a[6] & 15 | 64; a[8] = a[8] & 63 | 128; const h = [...a].map(b => b.toString(16).padStart(2, '0')).join(''); return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join('-'); };

  // ---- 屬性、鎖 ----
  let props = {};
  const P = { getProperty: k => k in props ? props[k] : null, setProperty: (k, v) => { if (String(v).length > 9216) throw Error('property too large'); props[k] = String(v); }, deleteProperty: k => { delete props[k]; }, getProperties: () => ({ ...props }) };

  // ---- 試算表：照真的行為，= 開頭變公式、像數字的字變數字、' 開頭才保留原文 ----
  const enter = v => { if (typeof v !== 'string') return v; if (v[0] === "'") return v.slice(1); if (v[0] === '=') return '#FORMULA'; if (v !== '' && !isNaN(v)) return +v; return v; };
  let books = {};
  function Sheet(name) {
    const rows = []; let max = 1000;
    return { getName: () => name, rows, setFrozenRows() {}, getLastRow: () => { let n = rows.length; while (n && rows[n - 1].every(c => c === '')) n--; return n; }, getMaxRows: () => max, insertRowsAfter: (r, n) => { max += n; },
      getDataRange: () => ({ getValues: () => rows.map(r => r.slice()) }),
      getRange: (r, c, nr, nc) => { if (r + nr - 1 > max) throw Error('outside the dimensions of the sheet'); return { setValues: v => { if (v.length !== nr || v.some(x => x.length !== nc)) throw Error('size mismatch'); v.forEach((x, i) => { while (rows.length < r + i) rows.push(Array(nc).fill('')); x.forEach((y, j) => { rows[r - 1 + i][c - 1 + j] = enter(y); }); }); } }; } };
  }

  // ---- 雲端硬碟 ----
  let files = {}, folders = {};
  const blob = (bytes, type, name) => ({ getBytes: () => bytes, getContentType: () => type, setName(n) { name = n; return this; }, getName: () => name });
  function File(b) { const id = rnd(), f = { getId: () => id, getName: () => b.getName(), getBlob: () => { if (f.trashed) throw Error('trashed'); return b; }, trashed: false, setTrashed(t) { f.trashed = t; }, moveTo() {}, getUrl: () => 'drive://' + id }; files[id] = f; return f; }
  function Folder(name) { const id = rnd(), kids = [], own = [], f = { getId: () => id, getName: () => name, getUrl: () => 'drive://' + id, kids, own, createFolder: n => { const k = Folder(n); kids.push(k); return k; }, createFile: b => { const x = File(b); own.push(x); return x; }, getFoldersByName: n => { const m = kids.filter(k => k.getName() === n); return { hasNext: () => !!m.length, next: () => m.shift() }; } }; folders[id] = f; return f; }
  const must = (o, id) => { if (!o[id]) throw Error('not found: ' + id); return o[id]; };

  Object.assign(G, {
    PropertiesService: { getScriptProperties: () => P },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    Logger: { log() {} },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ setMimeType() { return this; }, getContent: () => t }) },
    Utilities: {
      DigestAlgorithm: { SHA_256: 1 }, getUuid: rnd,
      computeDigest: (_, t) => signed(sha(utf8(t))), computeHmacSha256Signature: (m, k) => signed(hmac(m, k)),
      base64Decode: s => { const b = atob(s), a = new Int8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; },
      base64Encode: a => { const u = new Uint8Array(a.length); for (let i = 0; i < a.length; i++) u[i] = a[i]; let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); },
      newBlob: (b, t, n) => blob(b, t, n),
      formatDate: (d, tz, f) => { const p = {}; new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(d).forEach(x => { p[x.type] = x.value; }); return f.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute).replace('ss', p.second); },
    },
    SpreadsheetApp: { flush() {}, openById: id => must(books, id), create: () => { const id = rnd(), s = {}; return books[id] = { getId: () => id, getUrl: () => 'sheet://' + id, getSheetByName: n => s[n] || null, insertSheet: n => s[n] = Sheet(n) }; } },
    DriveApp: { createFolder: n => Folder(n), getFolderById: id => must(folders, id), getFileById: id => files[id] || (books[id] ? { moveTo() {} } : must(files, id)) },
  });
  G.GAS_SHIM = { reset() { props = {}; books = {}; files = {}; folders = {}; }, get props() { return props; }, get files() { return files; }, get books() { return books; }, get folders() { return folders; }, sha, hmac };
})(globalThis);
