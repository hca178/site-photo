/**
 * 工地定點拍照 後台（Google Apps Script）
 *
 * 做三件事：驗證帳號密碼、依角色擋下沒有權限的動作、把資料存進您的試算表和雲端硬碟。
 * 前端網頁拿不到試算表，也拿不到照片連結；每一次讀寫都要帶登入憑證經過這裡檢查。
 *
 * 安裝步驟見 docs/安裝步驟.md。第一次請在編輯器執行「初始化」。
 */

// ───────── 角色與權限 ─────────
const ROLES = { field: '使用端', inspector: '檢查員', admin: '管理員' };

// 每個動作允許的角色。沒有列在這裡的動作一律拒絕。
const ACTIONS = {
  sync:           { roles: ['field', 'inspector', 'admin'], run: doSync },
  images:         { roles: ['field', 'inspector', 'admin'], run: doImages },
  passwordChange: { roles: ['field', 'inspector', 'admin'], run: doPasswordChange, write: true },
  logout:         { roles: ['field', 'inspector', 'admin'], run: doLogout },
  photoAdd:       { roles: ['field', 'admin'], run: doPhotoAdd, write: true },
  photoDelete:    { roles: ['field', 'admin'], run: doPhotoDelete, write: true },
  photoReview:    { roles: ['inspector', 'admin'], run: doPhotoReview, write: true },
  pointSave:      { roles: ['admin'], run: doPointSave, write: true },
  planSave:       { roles: ['admin'], run: doPlanSave, write: true },
  settingsSave:   { roles: ['admin'], run: doSettingsSave, write: true },
  userList:       { roles: ['admin'], run: doUserList },
  userSave:       { roles: ['admin'], run: doUserSave, write: true },
};

const SESSION_DAYS = 30;
const MAX_FAILS = 5;            // 連續輸錯幾次就鎖定
const LOCK_MINUTES = 15;
const SETUP_KEY = '*setup';      // 設定碼的輸錯次數，和帳號分開記
const FIELD_DELETE_HOURS = 24;  // 使用端只能刪自己 24 小時內、還沒檢查的照片
const ROOT_FOLDER = '工地定點拍照_資料';

// ───────── 試算表欄位 ─────────
// [程式用的名稱, 試算表標題]
const TABLES = {
  users:  ['帳號', [['id', 'ID'], ['u', '帳號'], ['name', '姓名'], ['role', '角色'], ['active', '啟用'], ['salt', '驗證鹽值'], ['hash', '密碼雜湊'], ['pv', '密碼版本']]],
  plans:  ['平面圖', [['id', 'ID'], ['site', '基地'], ['floor', '樓層'], ['order', '順序'], ['w', '寬'], ['h', '高'], ['file', '檔案ID'], ['prev', '上一張底圖']]],
  points: ['定位點', [['id', 'ID'], ['plan', '平面圖ID'], ['n', '流水號'], ['name', '位置名稱'], ['x', '圖面X'], ['y', '圖面Y'], ['dir', '拍照方向'], ['item', '工項'], ['note', '備註'], ['deleted', '已刪除']]],
  photos: ['照片紀錄', [['id', 'ID'], ['pid', '定位點ID'], ['code', '拍照時編號'], ['site', '基地'], ['floor', '樓層'], ['place', '位置'], ['time', '拍照時間'], ['by', '拍照人'], ['note', '說明'], ['status', '檢查結果'], ['comment', '檢查意見'], ['reviewer', '檢查員'], ['reviewTime', '檢查時間'], ['at', '拍照時間值'], ['uid', '拍照人ID'], ['upAt', '上傳時間值'], ['reviewAt', '檢查時間值'], ['file', '照片檔案ID'], ['thumb', '縮圖檔案ID'], ['deleted', '已刪除']]],
};

// ───────── 安裝 ─────────
/** 第一次在編輯器執行。可以重複執行，不會清掉資料。 */
function 初始化() {
  const p = PropertiesService.getScriptProperties();
  if (!p.getProperty('PEPPER')) p.setProperty('PEPPER', randomKey_());
  if (!p.getProperty('REV')) p.setProperty('REV', '1');
  let folder;
  if (p.getProperty('FOLDER')) folder = DriveApp.getFolderById(p.getProperty('FOLDER'));
  else { folder = DriveApp.createFolder(ROOT_FOLDER); p.setProperty('FOLDER', folder.getId()); }
  if (!p.getProperty('SHEET')) {
    const ss = SpreadsheetApp.create('工地定點拍照_資料庫');
    p.setProperty('SHEET', ss.getId());
    DriveApp.getFileById(ss.getId()).moveTo(folder);
  }
  const ss = SpreadsheetApp.openById(p.getProperty('SHEET'));
  Object.keys(TABLES).forEach(k => {
    const [name, cols] = TABLES[k];
    if (ss.getSheetByName(name)) return;
    const sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, cols.length).setValues([cols.map(c => c[1])]);
    sh.setFrozenRows(1);
  });
  Logger.log('資料夾：' + folder.getUrl());
  Logger.log('試算表：' + ss.getUrl());
  if (readTable_('users').length) { Logger.log('帳號已經設定過，直接部署即可。'); return ''; }
  const code = String(100000000000 + Math.floor(parseInt(randomKey_().slice(0, 12), 16) % 900000000000));
  p.setProperty('SETUP', code);
  Logger.log('第一次設定碼（只能用一次）：' + code);
  return code;
}

/** 管理員忘記密碼時，在編輯器執行：產生一次性設定碼，可以重設三組帳號。照片和定位點不受影響。 */
function 重設帳號() {
  const p = PropertiesService.getScriptProperties();
  const users = readTable_('users');
  users.forEach(u => updateRow_('users', u.id, { active: false, pv: u.pv + 1 }));
  p.setProperty('SETUP', '');
  const code = String(100000000000 + Math.floor(parseInt(randomKey_().slice(0, 12), 16) % 900000000000));
  p.setProperty('SETUP', code);
  Logger.log('原有帳號已停用。新的設定碼（只能用一次）：' + code);
  return code;
}

// ───────── 入口 ─────────
function doGet() {
  return ContentService.createTextOutput('工地定點拍照後台運作中。請從拍照網頁登入。');
}

function doPost(e) {
  let out;
  try { out = { ok: true, data: handle_(JSON.parse(e.postData.contents)) }; }
  catch (err) {
    if (err && err.code) out = { ok: false, code: err.code, msg: err.message };
    else { console.error(err && err.stack || err); out = { ok: false, code: 'server', msg: '後台發生錯誤，請稍後再試。' }; }
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function handle_(q) {
  if (!q || typeof q !== 'object') fail_('bad', '要求格式不正確。');
  if (q.a === 'status') return { setup: !!PropertiesService.getScriptProperties().getProperty('SETUP') };
  if (q.a === 'setup') return withLock_(() => doSetup(q));
  if (q.a === 'login') return withLock_(() => doLogin(q));
  const act = Object.prototype.hasOwnProperty.call(ACTIONS, q.a) ? ACTIONS[q.a] : null;
  if (!act) fail_('bad', '沒有這個功能。');
  const run = () => {
    const me = auth_(q.t);
    if (act.roles.indexOf(me.role) < 0) fail_('forbidden', '「' + ROLES[me.role] + '」帳號不能做這個動作。');
    return act.run(q, me);
  };
  return act.write ? withLock_(run) : run();
}

function fail_(code, msg) { const e = new Error(msg); e.code = code; throw e; }

function withLock_(f) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) fail_('busy', '同時使用的人太多，請稍後再試。');
  try { const r = f(); SpreadsheetApp.flush(); return r; } finally { lock.releaseLock(); }
}

// ───────── 帳號、登入 ─────────
// 手機先把密碼做 PBKDF2，再把結果（key）送來；後台加鹽、加密鑰做 HMAC 後才存。
// 所以試算表裡、網路上都沒有原始密碼。
function hex_(bytes) { return bytes.map(b => ('0' + (b & 255).toString(16)).slice(-2)).join(''); }
function hmac_(text) { return hex_(Utilities.computeHmacSha256Signature(text, PropertiesService.getScriptProperties().getProperty('PEPPER'))); }
function sha_(text) { return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text)); }
function randomKey_() { return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''); }
function same_(a, b) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
function checkKey_(k) { if (typeof k !== 'string' || !/^[0-9a-f]{64}$/.test(k)) fail_('bad', '密碼格式不正確。'); return k; }
function secret_(key) { const salt = randomKey_(); return { salt: salt, hash: hmac_(salt + '|' + checkKey_(key)) }; }
function login_(u) {
  const s = String(u == null ? '' : u).trim().toLowerCase();
  if (!/^[a-z0-9_.\-]{3,30}$/.test(s)) fail_('bad', '帳號請用 3 到 30 個英文字母、數字、底線、點或減號。');
  return s;
}
const publicUser_ = u => ({ id: u.id, u: u.u, name: u.name, role: u.role, active: u.active });

function doSetup(q) {
  const p = PropertiesService.getScriptProperties(), code = p.getProperty('SETUP');
  if (!code) fail_('forbidden', '帳號已經設定過了，請直接登入。');
  throttle_(SETUP_KEY);
  if (!same_(String(q.code || ''), code)) { noteFail_(SETUP_KEY); fail_('auth', '設定碼不對。'); }
  const list = Array.isArray(q.accounts) ? q.accounts : [];
  if (Object.keys(ROLES).some(r => list.filter(a => a.role === r).length !== 1) || list.length !== 3) fail_('bad', '三種角色各要設定一組帳號。');
  const rows = list.map(a => Object.assign({ id: 'u' + randomKey_().slice(0, 12), u: login_(a.u), name: text_(a.name, 30) || ROLES[a.role], role: a.role, active: true, pv: 1 }, secret_(a.key)));
  if (new Set(rows.map(r => r.u)).size !== 3) fail_('bad', '三組帳號不能重複。');
  const old = readTable_('users');
  rows.forEach(r => {
    const o = old.find(x => x.u === r.u);  // 重設時沿用同名帳號，舊照片才會對到同一個人
    if (o) { r.id = o.id; r.pv = o.pv + 1; updateRow_('users', o.id, r); } else addRow_('users', r);
  });
  p.deleteProperty('SETUP');
  clearFail_(SETUP_KEY);
  return {};
}

function doLogin(q) {
  const bad = '帳號或密碼不對。';
  let name;
  try { name = login_(q.u); checkKey_(q.key); } catch (e) { fail_('auth', bad); }
  throttle_(name);
  const u = readTable_('users').find(x => x.u === name);
  const hash = hmac_((u ? u.salt : 'none') + '|' + q.key);
  if (!u || !u.active || !same_(hash, u.hash)) { noteFail_(name); fail_('auth', bad); }
  clearFail_(name);
  return { t: newSession_(u), user: publicUser_(u) };
}

function throttle_(name) {
  const f = JSON.parse(PropertiesService.getScriptProperties().getProperty(failKey_(name)) || 'null');
  if (f && f.n >= MAX_FAILS && f.until > Date.now()) fail_('locked', '輸錯太多次，請 ' + Math.ceil((f.until - Date.now()) / 60000) + ' 分鐘後再試。');
}
function noteFail_(name) {
  const p = PropertiesService.getScriptProperties();
  const all = p.getProperties(), now = Date.now(), key = failKey_(name), f = all[key] ? JSON.parse(all[key]) : null;
  Object.keys(all).forEach(k => { if (k.indexOf('F_') === 0 && JSON.parse(all[k]).until < now) p.deleteProperty(k); });
  p.setProperty(key, JSON.stringify({ n: (f && f.until > now ? f.n : 0) + 1, until: now + LOCK_MINUTES * 60000 }));
}
// 不存在的帳號也一樣會鎖定（分成 256 組，空間不會用完），從外面看不出哪些帳號存在
function failKey_(name) {
  if (name === SETUP_KEY || readTable_('users').some(u => u.u === name)) return 'F_' + name;
  return 'F_~' + sha_(name).slice(0, 2);
}
function clearFail_(name) { PropertiesService.getScriptProperties().deleteProperty(failKey_(name)); }

function newSession_(u) {
  const p = PropertiesService.getScriptProperties(), all = p.getProperties(), now = Date.now();
  Object.keys(all).forEach(k => { if (k.indexOf('S_') === 0 && JSON.parse(all[k]).exp < now) p.deleteProperty(k); });
  const t = randomKey_();
  p.setProperty('S_' + sha_(t).slice(0, 40), JSON.stringify({ u: u.id, pv: u.pv, exp: now + SESSION_DAYS * 864e5 }));
  return t;
}
function auth_(t) {
  const bad = () => fail_('login', '請重新登入。');
  if (typeof t !== 'string' || t.length < 32) bad();
  const s = JSON.parse(PropertiesService.getScriptProperties().getProperty('S_' + sha_(t).slice(0, 40)) || 'null');
  if (!s || s.exp < Date.now()) bad();
  // 每次都重新查帳號：停用、改密碼、換角色會立刻生效
  const u = readTable_('users').find(x => x.id === s.u);
  if (!u || !u.active || u.pv !== s.pv) bad();
  // 常用的人不會突然被登出：剩不到一半時間就自動延長
  if (s.exp - Date.now() < SESSION_DAYS * 432e5) PropertiesService.getScriptProperties().setProperty('S_' + sha_(t).slice(0, 40), JSON.stringify({ u: s.u, pv: s.pv, exp: Date.now() + SESSION_DAYS * 864e5 }));
  return u;
}
function doLogout(q) { PropertiesService.getScriptProperties().deleteProperty('S_' + sha_(q.t).slice(0, 40)); return {}; }

function doPasswordChange(q, me) {
  throttle_(me.u);
  if (!same_(hmac_(me.salt + '|' + checkKey_(q.old)), me.hash)) { noteFail_(me.u); fail_('auth', '目前的密碼不對。'); }
  const u = updateRow_('users', me.id, Object.assign({ pv: me.pv + 1 }, secret_(q.key)));
  return { t: newSession_(u) };
}

function doUserList() { return readTable_('users').map(publicUser_); }

function doUserSave(q, me) {
  const d = q.user || {}, all = readTable_('users'), old = d.id ? all.find(u => u.id === d.id) : null;
  if (d.id && !old) fail_('bad', '找不到這個帳號。');
  if (!ROLES[d.role]) fail_('bad', '請選擇角色。');
  const v = { u: login_(d.u), name: text_(d.name, 30), role: d.role, active: d.active !== false };
  if (!v.name) fail_('bad', '請填姓名。');
  if (all.some(u => u.u === v.u && u.id !== d.id)) fail_('bad', '這個帳號名稱已經有人用了。');
  if (old && old.id === me.id && (v.role !== 'admin' || !v.active)) fail_('bad', '不能停用自己，也不能取消自己的管理員角色。');
  // 帳號名稱是密碼運算的一部分，改名稱時要一起設新密碼
  if ((!old || old.u !== v.u) && !d.key) fail_('bad', '新帳號或改帳號名稱時，要設定密碼。');
  if (d.key) Object.assign(v, secret_(d.key));
  if (old) { if (d.key || old.role !== v.role || !v.active) v.pv = old.pv + 1; clearFail_(old.u); return publicUser_(updateRow_('users', old.id, v)); }
  v.id = 'u' + randomKey_().slice(0, 12); v.pv = 1;
  addRow_('users', v);
  return publicUser_(v);
}

// ───────── 讀資料 ─────────
function doSync(q, me) {
  const p = PropertiesService.getScriptProperties(), rev = p.getProperty('REV'), user = publicUser_(me);
  if (q.rev && q.rev === rev) return { same: true, rev: rev, user: user };
  return {
    rev: rev, user: user, settings: settings_(),
    plans: readTable_('plans').map(l => ({ id: l.id, site: l.site, floor: l.floor, order: l.order, w: l.w, h: l.h, file: l.file })),
    points: readTable_('points').filter(x => !x.deleted || me.role === 'admin'),
    photos: readTable_('photos').filter(x => !x.deleted).map(x => ({ id: x.id, pid: x.pid, at: x.at, by: x.by, uid: x.uid, upAt: x.upAt, note: x.note, status: x.status, comment: x.comment, reviewer: x.reviewer, reviewAt: x.reviewAt })),
  };
}
function settings_() { return JSON.parse(PropertiesService.getScriptProperties().getProperty('CFG') || '{"sites":{},"sep":"-","digits":2}'); }

/** kind: plan（一張）、full（一張）、thumb（最多 12 張）。只給紀錄裡有的檔案。 */
function doImages(q) {
  const kind = q.kind, ids = (Array.isArray(q.ids) ? q.ids : []).slice(0, kind === 'thumb' ? 12 : 1);
  if (['plan', 'full', 'thumb'].indexOf(kind) < 0) fail_('bad', '要求格式不正確。');
  const rows = readTable_(kind === 'plan' ? 'plans' : 'photos'), out = {};
  ids.forEach(id => {
    const r = rows.find(x => x.id === id && !x.deleted);
    if (!r) return;
    try { const b = DriveApp.getFileById(kind === 'thumb' ? r.thumb : r.file).getBlob(); out[id] = { type: b.getContentType(), b64: Utilities.base64Encode(b.getBytes()) }; } catch (e) { console.warn('讀不到檔案 ' + id); }
  });
  return out;
}

// ───────── 照片 ─────────
function doPhotoAdd(q, me) {
  const id = id_(q.id), had = readTable_('photos').find(x => x.id === id);
  const restore = me.role === 'admin' && q.restore, revive = had && had.deleted && restore;  // 從備份救回刪掉的照片
  if (had && !revive) { if (restore) return { id: id }; if (had.uid !== me.id) fail_('bad', '照片編號重複。'); return { id: id }; }  // 網路中斷後重傳，不會存成兩張
  const pt = readTable_('points').find(x => x.id === q.pid);
  if (!pt) fail_('gone', '這個定位點已經不存在。');
  const pl = readTable_('plans').find(x => x.id === pt.plan);
  if (!pl) fail_('gone', '這張平面圖已經不存在。');
  const now = Date.now(), at = Math.min(Number(q.at) || now, now), code = code_(pt, pl);
  const full = image_(q.full, 12e6), thumb = image_(q.thumb, 3e5);
  const day = Utilities.formatDate(new Date(at), 'Asia/Taipei', 'yyyyMMdd_HHmmss');
  const file = folder_(['照片', pl.site, pl.floor]).createFile(full.setName(code + '_' + day + '.jpg'));
  const small = folder_(['縮圖']).createFile(thumb.setName(id + '.jpg'));
  const row = { id: id, pid: pt.id, code: code, site: pl.site, floor: pl.floor, place: pt.name, time: time_(at), at: at, by: me.name, uid: me.id, upAt: now, note: text_(q.note, 300), status: '', comment: '', reviewer: '', reviewTime: '', reviewAt: 0, file: file.getId(), thumb: small.getId(), deleted: false };
  if (restore) {  // 管理員匯入備份時，保留原本的拍照人和檢查結果
    row.by = text_(restore.by, 30) || me.name;
    if (STATUS.indexOf(restore.status) > 0) Object.assign(row, { status: restore.status, comment: text_(restore.comment, 300), reviewer: text_(restore.reviewer, 30), reviewAt: Number(restore.reviewAt) || 0, reviewTime: restore.reviewAt ? time_(Number(restore.reviewAt)) : '' });
  }
  if (revive) updateRow_('photos', id, row); else addRow_('photos', row);
  bump_();
  return { id: id };
}

function doPhotoDelete(q, me) {
  const x = readTable_('photos').find(r => r.id === q.id && !r.deleted);
  if (!x) return {};
  if (me.role !== 'admin') {
    if (x.uid !== me.id) fail_('forbidden', '只能刪除自己拍的照片。');
    if (x.status) fail_('forbidden', '已經檢查過的照片，請管理員刪除。');
    if (Date.now() - x.upAt > FIELD_DELETE_HOURS * 36e5) fail_('forbidden', '超過 ' + FIELD_DELETE_HOURS + ' 小時的照片，請管理員刪除。');
  }
  updateRow_('photos', x.id, { deleted: true });
  [x.file, x.thumb].forEach(f => { try { DriveApp.getFileById(f).setTrashed(true); } catch (e) { console.warn('丟不進垃圾桶 ' + f); } });
  bump_();
  return {};
}

const STATUS = ['', '合格', '需重拍'];
function doPhotoReview(q, me) {
  const x = readTable_('photos').find(r => r.id === q.id && !r.deleted);
  if (!x) fail_('gone', '這張照片已經刪除。');
  if (STATUS.indexOf(q.status) < 0) fail_('bad', '檢查結果不正確。');
  const c = text_(q.comment, 300), now = Date.now();
  if (q.status === '需重拍' && !c) fail_('bad', '請寫明哪裡需要重拍。');
  updateRow_('photos', x.id, q.status ? { status: q.status, comment: c, reviewer: me.name, reviewAt: now, reviewTime: time_(now) } : { status: '', comment: '', reviewer: '', reviewAt: 0, reviewTime: '' });
  bump_();
  return {};
}

// ───────── 定位點、平面圖、設定（管理員） ─────────
function doPointSave(q) { savePoints_(q.points, ''); bump_(); return {}; }

/** newPlan：正要新增的平面圖，還不在表裡，但允許定位點指向它。 */
function savePoints_(points, newPlan) {
  const list = Array.isArray(points) ? points : [], plans = readTable_('plans');
  if (list.length > 500) fail_('bad', '一次最多存 500 個定位點。');
  const frac = v => { v = Number(v); if (!(v >= 0 && v <= 1)) fail_('bad', '定位點位置不正確。'); return v; };
  const rows = list.map(d => {
    if (d.plan !== newPlan && !plans.some(l => l.id === d.plan)) fail_('gone', '這張平面圖已經不存在。');
    const n = Math.floor(Number(d.n)); if (!(n >= 1 && n <= 9999)) fail_('bad', '流水號不正確。');
    return { id: id_(d.id), plan: d.plan, n: n, name: text_(d.name, 60), x: frac(d.x), y: frac(d.y), dir: ((Math.round(Number(d.dir) || 0) % 360) + 360) % 360, item: text_(d.item, 60), note: text_(d.note, 300), deleted: !!d.deleted };
  });
  // 讀一次、改好、整批寫回，一百個點也只要一次寫入
  const have = readTable_('points'), at = {}; have.forEach((h, i) => { at[h.id] = i; });
  const fresh = []; let changed = false;
  rows.forEach(r => { if (at[r.id] !== undefined) { have[at[r.id]] = r; changed = true; } else fresh.push(r); });
  if (changed) writeAll_('points', have);
  addRows_('points', fresh);
}

function doPlanSave(q) {
  const d = q.plan || {}, id = id_(d.id), all = readTable_('plans'), old = all.find(l => l.id === id);
  if (d.undo) {  // 換錯底圖：和上一張對調
    const was = old && old.prev ? JSON.parse(old.prev) : null; if (!was) fail_('bad', '沒有上一張底圖可以換回。');
    updateRow_('plans', id, { file: was.file, w: was.w, h: was.h, prev: JSON.stringify({ file: old.file, w: old.w, h: old.h }) }); bump_(); return {};
  }
  const v = { id: id, site: text_(d.site, 40), floor: text_(d.floor, 20) };
  if (!v.site || !v.floor) fail_('bad', '請填基地和樓層。');
  if (all.some(l => l.id !== id && l.site === v.site && l.floor.toUpperCase() === v.floor.toUpperCase())) fail_('bad', '這個樓層已經有了。');
  if (d.image) {
    const w = Math.round(Number(d.w)), h = Math.round(Number(d.h));
    if (!(w > 0 && h > 0 && w <= 12000 && h <= 12000)) fail_('bad', '圖片尺寸不正確。');
    const b = image_(d.image, 25e6);
    // 舊底圖留在雲端硬碟，換錯可以找回
    v.file = folder_(['平面圖']).createFile(b.setName(v.site + '_' + v.floor + '_' + Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyyMMdd_HHmmss') + (b.getContentType() === 'image/png' ? '.png' : '.jpg'))).getId();
    v.w = w; v.h = h;
  } else if (!old) fail_('bad', '請選一張圖。');
  v.order = old ? old.order : all.reduce((m, l) => Math.max(m, l.order), 0) + 1;
  if (old && d.image) v.prev = JSON.stringify({ file: old.file, w: old.w, h: old.h });
  if (!old) savePoints_(q.points, id);  // 定位點先存：中途失敗時樓層還不存在，可以整個重來
  if (old) updateRow_('plans', id, v); else addRow_('plans', v);
  bump_();
  return {};
}

function doSettingsSave(q) {
  const s = q.settings || {}, sites = {}, codes = [];
  Object.keys(s.sites || {}).slice(0, 50).forEach(k => {
    const c = text_(s.sites[k], 10), n = text_(k, 40);
    if (!c || !n) fail_('bad', '代號不能空白。');
    if (codes.indexOf(c) >= 0) fail_('bad', '代號不能重複。');
    codes.push(c); sites[n] = c;
  });
  const frames = {};
  Object.keys(s.frames || {}).slice(0, 50).forEach(k => { const f = s.frames[k], o = {}; ['x', 'y', 'w', 'h', 'ar', 'W', 'H'].forEach(i => { if (isFinite(f[i])) o[i] = Number(f[i]); }); frames[text_(k, 40)] = o; });
  PropertiesService.getScriptProperties().setProperty('CFG', JSON.stringify({ sites: sites, sep: text_(s.sep, 2) || '-', digits: Number(s.digits) === 3 ? 3 : 2, frames: frames }));
  bump_();
  return {};
}

// ───────── 小工具 ─────────
// 先把試算表寫完再換版本號，不然別人可能拿到新版本號、舊資料，之後就一直以為沒有變動
function bump_() { SpreadsheetApp.flush(); const p = PropertiesService.getScriptProperties(); p.setProperty('REV', String(Number(p.getProperty('REV') || 1) + 1)); }
function text_(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max); }
function id_(v) { if (typeof v !== 'string' || !/^[A-Za-z0-9_\-]{1,40}$/.test(v)) fail_('bad', '編號格式不正確。'); return v; }
function time_(t) { return Utilities.formatDate(new Date(t), 'Asia/Taipei', 'yyyy-MM-dd HH:mm'); }
function code_(pt, pl) { const c = settings_(); return [c.sites[pl.site] || pl.site, pl.floor, ('0000' + pt.n).slice(-Math.max(c.digits, String(pt.n).length))].join(c.sep).replace(/[\/\\:*?"<>|]/g, '_'); }

/** 只收真的 JPEG／PNG，看檔頭，不相信對方說的格式。 */
function image_(b64, max) {
  if (typeof b64 !== 'string' || !b64 || b64.length > max * 4 / 3 + 8) fail_('bad', '圖片太大或沒有內容。');
  const bytes = Utilities.base64Decode(b64), b = i => bytes[i] & 255;
  const type = b(0) === 0xff && b(1) === 0xd8 ? 'image/jpeg' : b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4e && b(3) === 0x47 ? 'image/png' : '';
  if (!type) fail_('bad', '只能上傳 JPG 或 PNG。');
  return Utilities.newBlob(bytes, type);
}
function folder_(path) {
  let f = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('FOLDER'));
  path.forEach(n => { n = n.replace(/[\/\\]/g, '_'); const it = f.getFoldersByName(n); f = it.hasNext() ? it.next() : f.createFolder(n); });
  return f;
}

// ───────── 試算表讀寫 ─────────
function sheet_(k) { return SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET')).getSheetByName(TABLES[k][0]); }
// 文字前面加 '，試算表才不會把「=」開頭當公式、把「0012」變成數字
function cell_(v) { return typeof v === 'string' ? (v ? "'" + v : '') : v == null ? '' : v; }
function readTable_(k) {
  const v = sheet_(k).getDataRange().getValues(), cols = TABLES[k][1];
  return v.slice(1).filter(r => r[0] !== '').map(r => { const o = {}; cols.forEach((c, i) => { o[c[0]] = r[i]; }); return o; });
}
function addRow_(k, o) { addRows_(k, [o]); }
function addRows_(k, list) {
  if (!list.length) return;
  const sh = sheet_(k), cols = TABLES[k][1];
  const short = sh.getLastRow() + list.length - sh.getMaxRows();
  if (short > 0) sh.insertRowsAfter(sh.getMaxRows(), short + 200);  // 新試算表只有 1000 列
  sh.getRange(sh.getLastRow() + 1, 1, list.length, cols.length).setValues(list.map(o => cols.map(c => cell_(o[c[0]]))));
}
function writeAll_(k, list) {
  const cols = TABLES[k][1], blank = sheet_(k).getLastRow() - 1 - list.length;
  // 有人手動留了空白列時，整批寫回會往上補，尾端多出來的列要清空
  if (blank > 0) sheet_(k).getRange(2 + list.length, 1, blank, cols.length).setValues(Array.from({ length: blank }, () => cols.map(() => '')));
  sheet_(k).getRange(2, 1, list.length, cols.length).setValues(list.map(o => cols.map(c => cell_(o[c[0]]))));
}
function updateRow_(k, id, change) {
  const sh = sheet_(k), cols = TABLES[k][1], v = sh.getDataRange().getValues(), i = v.findIndex((r, n) => n && r[0] === id);
  if (i < 0) fail_('gone', '找不到這筆資料。');
  const o = {}; cols.forEach((c, j) => { o[c[0]] = change[c[0]] !== undefined ? change[c[0]] : v[i][j]; });
  sh.getRange(i + 1, 1, 1, cols.length).setValues([cols.map(c => cell_(o[c[0]]))]);
  return o;
}
