// 和後台溝通。只有這個檔案知道後台在哪裡。
{
const mem = {};
const keep = {
  get(k) { try { return localStorage.getItem('sp2.' + k) ?? mem[k] ?? null; } catch { return mem[k] ?? null; } },
  set(k, v) { mem[k] = v; try { v == null ? localStorage.removeItem('sp2.' + k) : localStorage.setItem('sp2.' + k, v); } catch { /* 無痕模式：只記到關閉為止 */ } },
};
const URL_RULE = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
const server = () => SP.config.server || keep.get('server') || '';

async function viaNetwork(body, wait) {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), wait);
  try {
    // text/plain 才不會觸發 Apps Script 不支援的 CORS 預檢
    const r = await fetch(server(), { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body, credentials: 'omit', redirect: 'follow', signal: stop.signal });
    return await r.text();
  } catch { throw { code: 'offline', msg: '連不上後台，請檢查網路。' }; }
  finally { clearTimeout(t); }
}

const api = {
  keep, server, URL_RULE,
  transport: viaNetwork,   // 示範版會換成瀏覽器內的假後台
  session: JSON.parse(keep.get('session') || 'null'),
  setSession(s) { api.session = s; keep.set('session', s && JSON.stringify(s)); },
  async call(a, data = {}, wait = 60000) {
    const t = api.session?.t, text = await api.transport(JSON.stringify({ ...data, a, t }), wait);
    let r; try { r = JSON.parse(text); } catch { throw { code: 'server', msg: '後台沒有正確回應。請確認網址，並確認部署時「誰可以存取」選的是「所有人」。' }; }
    if (r.ok) return r.data;
    if (r.code === 'login' && t && api.session?.t === t) api.onExpired?.();
    throw { code: r.code, msg: r.msg };
  },
  /** 密碼在手機上先運算 60 萬次再送出，後台和網路上都看不到原始密碼。 */
  async key(user, password) {
    const enc = new TextEncoder(), base = await crypto.subtle.importKey('raw', enc.encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('site-photo|' + user.trim().toLowerCase()), iterations: SP.config.iterations || 600000 }, base, 256);
    return Array.from(new Uint8Array(bits), b => b.toString(16).padStart(2, '0')).join('');
  },
  passwordProblem(p) { return p.length < 8 ? '密碼至少 8 個字。' : /^(.)\1+$/.test(p) || /^(12345678|87654321|password)/i.test(p) ? '這組密碼太容易猜，請換一組。' : ''; },
};
SP.api = api;
}
