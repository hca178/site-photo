// 後台測試：node --test test/
const { test, beforeEach } = require('node:test'), assert = require('node:assert'), fs = require('fs'), vm = require('vm'), path = require('path'), crypto = require('crypto');
require('./gas-shim.js');
vm.runInThisContext(fs.readFileSync(path.join(__dirname, '../server/Code.gs'), 'utf8') + ';globalThis.SRV={初始化,重設帳號,doPost,readTable_,TABLES,ACTIONS}');
const S = globalThis.GAS_SHIM, X = globalThis.SRV;
const call = (a, o = {}) => JSON.parse(X.doPost({ postData: { contents: JSON.stringify({ a, ...o }) } }).getContent());
const ok = (a, o) => { const r = call(a, o); assert.ok(r.ok, a + ' → ' + JSON.stringify(r)); return r.data; };
const no = (code, a, o) => { const r = call(a, o); assert.equal(r.ok, false, a + ' 應該被拒絕'); assert.equal(r.code, code, r.msg); return r; };
const key = p => crypto.createHash('sha256').update(p).digest('hex');
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64'), PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1]).toString('base64');
const ACC = ['field', 'inspector', 'admin'].map(role => ({ role, u: role + '1', name: role, key: key(role) }));
let T;
beforeEach(() => {
  S.reset(); const code = X.初始化(); ok('setup', { code, accounts: ACC }); T = {};
  for (const a of ACC) T[a.role] = ok('login', { u: a.u, key: a.key }).t;
  ok('planSave', { t: T.admin, plan: { id: 'L', site: '大基地', floor: '1F', w: 100, h: 80, image: PNG } });
  ok('settingsSave', { t: T.admin, settings: { sites: { 大基地: 'A' }, sep: '-', digits: 2 } });
  ok('pointSave', { t: T.admin, points: [{ id: 'P', plan: 'L', n: 1, name: '車道', x: .5, y: .5, dir: 90 }] });
});
const shoot = (id = 'F', o = {}) => ok('photoAdd', { t: T.field, id, pid: 'P', at: Date.now(), note: '', full: JPG, thumb: JPG, ...o });
const photos = () => ok('sync', { t: T.field }).photos;

test('SHA-256 和 HMAC 替身算得對', () => {
  for (const m of ['', 'abc', '中文'.repeat(40)]) { assert.equal(Buffer.from(S.sha(Buffer.from(m))).toString('hex'), crypto.createHash('sha256').update(m).digest('hex')); assert.equal(Buffer.from(S.hmac(m, 'k'.repeat(70))).toString('hex'), crypto.createHmac('sha256', 'k'.repeat(70)).update(m).digest('hex')); }
});
test('設定碼只能用一次，錯的不行', () => {
  no('forbidden', 'setup', { code: '1', accounts: ACC });
  S.reset(); X.初始化(); no('auth', 'setup', { code: '1', accounts: ACC }); assert.equal(X.readTable_('users').length, 0);
});
test('初始化可以重複執行，不會動到資料', () => { assert.equal(X.初始化(), ''); assert.equal(ok('sync', { t: T.admin }).points.length, 1); });
test('試算表不存原始密碼或送來的 key', () => { const s = JSON.stringify(X.readTable_('users')); for (const a of ACC) assert.ok(!s.includes(a.key)); });
test('回傳的帳號資料沒有雜湊', () => { for (const s of [ok('userList', { t: T.admin }), ok('sync', { t: T.field })]) assert.ok(!/hash|salt/.test(JSON.stringify(s))); });
test('錯密碼、沒登入、亂編憑證都進不來', () => {
  const a = no('auth', 'login', { u: 'field1', key: key('x') }), b = no('auth', 'login', { u: 'nobody', key: key('x') }); assert.equal(a.msg, b.msg);
  no('login', 'sync'); no('login', 'sync', { t: 'x'.repeat(64) }); no('login', 'images', { kind: 'full', ids: ['F'] });
});
test('輸錯 5 次鎖定，不存在的帳號看起來一樣', () => {
  for (const u of ['field1', 'nobody']) { for (let i = 0; i < 5; i++) no('auth', 'login', { u, key: key('x') }); no('locked', 'login', { u, key: key('field') }); }
  ok('login', { u: 'admin1', key: key('admin') });
});
test('權限表：每個動作對每個角色', () => {
  for (const [a, d] of Object.entries(X.ACTIONS)) for (const r of ['field', 'inspector', 'admin']) if (!d.roles.includes(r)) no('forbidden', a, { t: T[r] });
  assert.deepEqual(X.ACTIONS.photoReview.roles, ['inspector', 'admin']); assert.deepEqual(X.ACTIONS.userSave.roles, ['admin']);
  no('bad', 'constructor', { t: T.admin }); no('bad', '__proto__', { t: T.admin });
});
test('拍照、重傳不重複、檔案歸到樓層資料夾', () => {
  shoot(); shoot(); assert.equal(photos().length, 1); assert.equal(photos()[0].by, 'field');
  const root = Object.values(S.folders).find(f => f.getName() === '1F'); assert.match(root.own[0].getName(), /^A-1F-01_\d{8}_\d{6}\.jpg$/);
  assert.equal(ok('images', { t: T.inspector, kind: 'full', ids: ['F'] }).F.b64, JPG);
  no('bad', 'photoAdd', { t: T.admin, id: 'F', pid: 'P', full: JPG, thumb: JPG });
  no('bad', 'photoAdd', { t: T.field, id: 'G', pid: 'P', full: Buffer.from('<svg>').toString('base64'), thumb: JPG });
});
test('使用端不能冒用別人名字或自己打檢查結果', () => { shoot('F', { restore: { by: '別人', status: '合格' }, uid: 'x', status: '合格' }); assert.equal(photos()[0].by, 'field'); assert.equal(photos()[0].status, ''); });
test('檢查流程；檢查過的照片使用端不能刪', () => {
  shoot(); no('bad', 'photoReview', { t: T.inspector, id: 'F', status: '需重拍', comment: ' ' });
  ok('photoReview', { t: T.inspector, id: 'F', status: '需重拍', comment: '太暗' }); assert.equal(photos()[0].comment, '太暗'); assert.equal(photos()[0].reviewer, 'inspector');
  no('forbidden', 'photoDelete', { t: T.field, id: 'F' }); ok('photoDelete', { t: T.admin, id: 'F' }); assert.equal(photos().length, 0);
  assert.deepEqual(ok('images', { t: T.admin, kind: 'full', ids: ['F'] }), {});
});
test('使用端只能刪自己的、24 小時內的', () => {
  ok('userSave', { t: T.admin, user: { u: 'field2', name: '乙', role: 'field', key: key('2') } }); const t2 = ok('login', { u: 'field2', key: key('2') }).t;
  shoot(); no('forbidden', 'photoDelete', { t: t2, id: 'F' });
  const now = Date.now; Date.now = () => now() + 25 * 36e5; try { no('forbidden', 'photoDelete', { t: T.field, id: 'F' }); } finally { Date.now = now; }
  ok('photoDelete', { t: T.field, id: 'F' });
});
test('停用、換角色、改密碼後，舊登入立刻失效', () => {
  const id = ok('userList', { t: T.admin }).find(u => u.role === 'field').id;
  ok('userSave', { t: T.admin, user: { id, u: 'field1', name: '甲', role: 'field', active: false } }); no('login', 'sync', { t: T.field }); no('auth', 'login', { u: 'field1', key: key('field') });
  no('auth', 'passwordChange', { t: T.inspector, old: key('x'), key: key('n') });
  const n = ok('passwordChange', { t: T.inspector, old: key('inspector'), key: key('n') }).t; no('login', 'sync', { t: T.inspector }); ok('sync', { t: n }); ok('login', { u: 'inspector1', key: key('n') });
});
test('管理員不能把自己鎖在外面；帳號名稱規則', () => {
  const me = ok('userList', { t: T.admin }).find(u => u.role === 'admin');
  no('bad', 'userSave', { t: T.admin, user: { ...me, active: false } }); no('bad', 'userSave', { t: T.admin, user: { ...me, role: 'field' } });
  no('bad', 'userSave', { t: T.admin, user: { u: 'field1', name: 'x', role: 'field', key: key('1') } }); no('bad', 'userSave', { t: T.admin, user: { u: 'newone', name: 'x', role: 'field' } });
  no('bad', 'userSave', { t: T.admin, user: { ...me, u: 'renamed' } });
});
test('登出後憑證失效；30 天後過期', () => { ok('logout', { t: T.field }); no('login', 'sync', { t: T.field }); const now = Date.now; Date.now = () => now() + 31 * 864e5; try { no('login', 'sync', { t: T.admin }); } finally { Date.now = now; } });
test('文字不會被試算表當成公式或數字', () => { ok('pointSave', { t: T.admin, points: [{ id: 'P', plan: 'L', n: 1, name: '=HYPERLINK("x")', x: 0, y: 1, dir: 725, item: '0012', note: "'引號" }] }); const p = ok('sync', { t: T.field }).points[0]; assert.equal(p.name, '=HYPERLINK("x")'); assert.equal(p.item, '0012'); assert.equal(p.note, "'引號"); assert.equal(p.dir, 5); });
test('樓層像數字、帳號全數字、編號像科學記號也不變形', () => {
  ok('planSave', { t: T.admin, plan: { id: '1e5', site: '01', floor: '2', w: 1, h: 1, image: PNG } }); const l = ok('sync', { t: T.admin }).plans.find(x => x.id === '1e5'); assert.equal(l.site, '01'); assert.equal(l.floor, '2');
  ok('userSave', { t: T.admin, user: { u: '0912345', name: '丙', role: 'field', key: key('3') } }); ok('login', { u: '0912345', key: key('3') });
});
test('超過 1000 列還能存', () => { const pts = Array.from({ length: 500 }, (_, i) => ({ id: 'q' + i, plan: 'L', n: i + 2, x: .1, y: .1 })); for (const k of 'abc') ok('pointSave', { t: T.admin, points: pts.map(p => ({ ...p, id: k + p.id })) }); assert.equal(ok('sync', { t: T.field }).points.length, 1501); });
test('沒有變動時 sync 只回 same；刪除的定位點只有管理員看得到', () => {
  const r = ok('sync', { t: T.field }); assert.equal(ok('sync', { t: T.field, rev: r.rev }).same, true);
  ok('pointSave', { t: T.admin, points: [{ id: 'P', plan: 'L', n: 1, x: .5, y: .5, deleted: true }] }); assert.equal(ok('sync', { t: T.field, rev: r.rev }).points.length, 0); assert.equal(ok('sync', { t: T.admin }).points.length, 1); shoot();
});
test('管理員匯入備份時保留拍照人和檢查結果', () => { ok('photoAdd', { t: T.admin, id: 'B', pid: 'P', at: 1e12, full: JPG, thumb: JPG, restore: { by: '老王', status: '合格', reviewer: '小李', reviewAt: 1.1e12 } }); const p = photos()[0]; assert.equal(p.by, '老王'); assert.equal(p.status, '合格'); assert.equal(p.at, 1e12); });
test('從備份救回刪掉的照片，別人拍的也可以', () => {
  shoot(); ok('photoDelete', { t: T.admin, id: 'F' }); no('forbidden', 'photoReview', { t: T.field, id: 'F' });
  ok('photoAdd', { t: T.admin, id: 'F', pid: 'P', at: 1e12, full: JPG, thumb: JPG, restore: { by: '現場' } }); assert.equal(photos().length, 1); assert.equal(photos()[0].by, '現場'); assert.ok(ok('images', { t: T.field, kind: 'full', ids: ['F'] }).F);
  ok('photoAdd', { t: T.admin, id: 'F', pid: 'P', full: JPG, thumb: JPG, restore: {} }); assert.equal(photos().length, 1);
});
test('先寫完試算表才換版本號', () => {
  shoot('Z'); const log = [], f = SpreadsheetApp.flush, p = PropertiesService.getScriptProperties(), s = p.setProperty; SpreadsheetApp.flush = () => log.push('flush'); p.setProperty = (k, v) => { if (k === 'REV') log.push('rev'); s(k, v); };
  try { ok('photoDelete', { t: T.field, id: 'Z' }); } finally { SpreadsheetApp.flush = f; p.setProperty = s; } assert.equal(log[0], 'flush'); assert.equal(log[1], 'rev');
});
test('新樓層和定位點一次存；換底圖可以換回', () => {
  no('bad', 'planSave', { t: T.admin, plan: { id: 'M', site: '大基地', floor: '2F', w: 9, h: 9, image: PNG }, points: [{ id: 'm1', plan: 'M', n: 1, x: 5, y: 0 }] }); assert.equal(ok('sync', { t: T.admin }).plans.length, 1);
  ok('planSave', { t: T.admin, plan: { id: 'M', site: '大基地', floor: '2F', w: 9, h: 9, image: PNG }, points: [{ id: 'm1', plan: 'M', n: 1, x: .5, y: 0 }] }); assert.equal(ok('sync', { t: T.admin }).points.length, 2);
  const get = () => ok('sync', { t: T.admin }).plans.find(l => l.id === 'L'), a = get(); no('bad', 'planSave', { t: T.admin, plan: { id: 'L', undo: true } });
  ok('planSave', { t: T.admin, plan: { id: 'L', site: '大基地', floor: '1F', w: 7, h: 7, image: PNG } }); assert.notEqual(get().file, a.file); ok('planSave', { t: T.admin, plan: { id: 'L', undo: true } }); assert.deepEqual(get(), a);
});
test('整批改定位點；試算表有空白列也不會重複或漏掉', () => {
  ok('pointSave', { t: T.admin, points: ['a', 'b', 'c'].map((id, i) => ({ id, plan: 'L', n: i + 2, x: .1, y: .1 })) }); const rows = Object.values(S.books)[0].getSheetByName('定位點').rows; rows.splice(2, 0, Array(10).fill(''));
  ok('pointSave', { t: T.admin, points: [{ id: 'c', plan: 'L', n: 4, name: '改', x: .1, y: .1 }] }); const p = ok('sync', { t: T.admin }).points; assert.deepEqual(p.map(x => x.id).sort(), ['P', 'a', 'b', 'c']); assert.equal(p.find(x => x.id === 'c').name, '改');
});
test('常用的登入會自動延長', () => { const now = Date.now; let d = 0; Date.now = () => now() + d * 864e5; try { for (d = 20; d < 100; d += 20) ok('sync', { t: T.field }); } finally { Date.now = now; } });
test('重設帳號後舊帳號失效，同名帳號仍是同一人', () => { shoot(); const id = photos()[0].uid, code = X.重設帳號(); no('login', 'sync', { t: T.admin }); ok('setup', { code, accounts: ACC.map(a => ({ ...a, key: key('new') })) }); const r = ok('login', { u: 'field1', key: key('new') }); assert.equal(r.user.id, id); T.field = r.t; assert.equal(photos().length, 1); });
test('壞資料不會洩漏錯誤細節', () => { const r = JSON.parse(X.doPost({ postData: { contents: '{' } }).getContent()); assert.equal(r.code, 'server'); assert.ok(!/JSON|token/i.test(r.msg)); });
