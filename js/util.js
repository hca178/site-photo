// 共用小工具
{
const $ = id => document.getElementById(id);
function el(tag, props = {}, ...kids) {
  const { data, attrs, ...rest } = props, e = Object.assign(document.createElement(tag), rest);
  for (const k in data) e.dataset[k] = data[k];
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  e.append(...kids.filter(k => k != null && k !== false));
  return e;
}
const two = n => String(n).padStart(2, '0');
const day = t => { const d = new Date(t); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
const time = t => { const d = new Date(t); return two(d.getHours()) + ':' + two(d.getMinutes()); };
const uid = () => Date.now().toString(36) + Array.from(crypto.getRandomValues(new Uint8Array(5)), b => (b % 36).toString(36)).join('');

const DIRS = ['圖面上方', '右上方', '右方', '右下方', '下方', '左下方', '左方', '左上方'];
const dirText = d => DIRS[Math.round(d / 45) % 8] + '（' + d + ' 度）';

const ROLES = {
  field: { name: '使用端', does: '拍照、補拍、看檢查結果' },
  inspector: { name: '檢查員', does: '看照片，判定合格或需重拍' },
  admin: { name: '管理員', does: '帳號、平面圖、定位點、設定和備份' },
};

// ---- 訊息 ----
let toastTimer;
function toast(text, undo) {
  const b = $('toast');
  b.hidden = false; b.firstElementChild.textContent = text;
  const u = b.lastElementChild; u.hidden = !undo; u.onclick = () => { b.hidden = true; undo(); };
  // 對話框開著時，訊息要放進對話框裡才看得到
  ([...document.querySelectorAll('dialog[open]')].pop() || document.body).append(b);
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { b.hidden = true; }, undo ? 8000 : 4500);
}
/** 頁面內的確認視窗，回傳 true 或 false。 */
function ask(text, yes, no = '取消') {
  return new Promise(done => {
    const d = el('dialog', { className: 'ask' }, el('p', { textContent: text }));
    const end = v => { d.close(); d.remove(); done(v); };
    d.append(el('div', { className: 'row' }, el('button', { className: 'go', textContent: yes, onclick: () => end(true) }), el('button', { textContent: no, onclick: () => end(false) })));
    d.addEventListener('cancel', e => { e.preventDefault(); end(false); });
    document.body.append(d); d.showModal();
  });
}
/** 執行動作時鎖住按鈕，錯誤寫在 out。 */
async function during(btn, out, f) {
  if (btn.disabled) return;
  btn.disabled = true; if (out) out.textContent = '';
  try { return await f(); }
  catch (e) { const m = e.msg || '沒有完成，請再試一次。'; if (!e.msg) console.error(e); if (out) out.textContent = m; else toast(m); }
  finally { btn.disabled = false; }
}

// ---- 檔案 ----
const toB64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.slice(r.result.indexOf(',') + 1)); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
function fromB64(b64, type) { const s = atob(b64), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return new Blob([a], { type }); }
const canvasBlob = (c, type, q) => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('toBlob')), type, q));
/** 縮到最長邊 max，轉成 JPEG。 */
async function shrink(file, max, quality) {
  const b = await createImageBitmap(file, { imageOrientation: 'from-image' }), k = Math.min(1, max / Math.max(b.width, b.height));
  const c = el('canvas', { width: Math.max(1, Math.round(b.width * k)), height: Math.max(1, Math.round(b.height * k)) }), x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height); b.close();
  const out = await canvasBlob(c, 'image/jpeg', quality); c.width = c.height = 0;
  return out;
}
/** 存檔：claude.ai 頁面、Android 外殼、一般瀏覽器各有做法。 */
async function saveFile(filename, data) {
  const blob = data instanceof Blob ? data : new Blob([data], { type: 'text/csv;charset=utf-8' });
  const host = globalThis.claude?.use ? await claude.use('downloads').catch(() => null) : null;
  if (host) { try { await host.save({ filename, data: blob }); return true; } catch (e) { if (e.code !== 'declined') toast('沒有下載成功。'); return false; } }
  if (globalThis.Phone) {
    if (!Phone.begin()) { toast('沒有下載成功。'); return false; }
    for (let i = 0; i < blob.size; i += 786432) if (!Phone.add(await toB64(blob.slice(i, i + 786432)))) { toast('沒有下載成功。'); return false; }
    Phone.finish(filename); return true;
  }
  const file = new File([blob], filename, { type: blob.type });
  // iPhone 從主畫面開啟時，下載連結不可靠，改用分享選單（可存到「檔案」或「照片」）
  // 分享選單一定要由手指點擊開啟，準備檔案花太久就會被擋，所以備好後再請使用者按一次
  if (/iPhone|iPad/.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) return new Promise(done => {
    const d = el('dialog', { className: 'ask' }, el('p', { textContent: `檔案準備好了：${filename}` })), end = v => { d.close(); d.remove(); done(v); };
    d.append(el('div', { className: 'row' }, el('button', { className: 'go', textContent: '儲存檔案', onclick: () => navigator.share({ files: [file] }).then(() => end(true), e => { if (e.name !== 'AbortError') toast('沒有存成功，請再按一次。'); }) }), el('button', { textContent: '取消', onclick: () => end(false) })));
    d.addEventListener('cancel', e => { e.preventDefault(); end(false); }); document.body.append(d); d.showModal();
  });
  const a = el('a', { href: URL.createObjectURL(blob), download: filename }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return true;
}
function csv(rows) {
  const cell = v => { v = String(v ?? ''); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return '"' + v.replaceAll('"', '""') + '"'; };
  return '\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n');
}

Object.assign(SP, { $, el, day, time, uid, two, DIRS, dirText, ROLES, toast, ask, during, toB64, fromB64, canvasBlob, shrink, saveFile, csv });
}
